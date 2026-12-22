<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ApplicationSetting;
use App\Models\AutomationRule;
use App\Models\Contact;
use App\Models\Message;
use App\Models\MessageTemplate;
use App\Models\WebhookDelivery;
use App\Services\AiAssistantService;
use App\Services\AutomationEngine;
use App\Services\MessageService;
use App\Services\TenantContext;
use App\Services\WhatsAppGatewayService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class PublicApiController extends Controller
{
    public function __construct(
        protected TenantContext $tenantContext,
        protected WhatsAppGatewayService $gateway,
        protected MessageService $messageService,
        protected AutomationEngine $automationEngine,
        protected AiAssistantService $aiAssistant
    ) {}

    public function account(): JsonResponse
    {
        $tenant = $this->tenantContext->get();

        return response()->json([
            'success' => true,
            'data' => [
                'id' => $tenant->id,
                'name' => $tenant->name,
                'whatsapp_number' => $tenant->whatsapp_number,
                'status' => $tenant->status,
                'rate_limit_per_minute' => $tenant->rate_limit_per_minute,
                'webhook_url' => $tenant->webhook_url,
                'whatsapp' => $this->gateway->status(),
            ],
        ]);
    }

    public function connect(): JsonResponse
    {
        $status = $this->gateway->connect();

        return response()->json([
            'success' => true,
            'data' => [
                'status' => $status['status'],
                'phone_number' => $status['phone_number'],
                'display_name' => $status['display_name'],
                'qr_code' => $status['qr_code'],
                'qr_updated_at' => $status['qr_updated_at'] ?? null,
                'last_error' => $status['last_error'] ?? null,
            ],
        ]);
    }

    public function status(): JsonResponse
    {
        $status = $this->gateway->status();

        return response()->json([
            'success' => true,
            'data' => [
                'status' => $status['status'],
                'phone_number' => $status['phone_number'],
                'display_name' => $status['display_name'],
                'qr_code' => $status['qr_code'],
                'qr_updated_at' => $status['qr_updated_at'] ?? null,
                'last_connected_at' => $status['last_connected_at'] ?? null,
                'last_error' => $status['last_error'] ?? null,
            ],
        ]);
    }

    public function disconnect(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'logout' => ['sometimes', 'boolean'],
        ]);

        $status = $this->gateway->disconnect((bool) ($validated['logout'] ?? false));

        return response()->json([
            'success' => true,
            'data' => [
                'status' => $status['status'],
                'phone_number' => $status['phone_number'],
            ],
        ]);
    }

    public function sendMessage(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'phone_number' => ['required', 'string', 'max:32'],
            'name' => ['nullable', 'string', 'max:160'],
            'content' => ['nullable', 'string', 'max:4096'],
            'template_id' => ['nullable', 'integer'],
            'variables' => ['nullable', 'array'],
            'attachment' => ['nullable', 'file', 'max:16384', 'mimes:jpg,jpeg,png,webp,gif,pdf,doc,docx,xls,xlsx,csv,txt,mp4,mp3,ogg'],
            'media_base64' => ['nullable', 'string'],
            'media_mime' => ['nullable', 'string', 'max:128'],
            'media_filename' => ['nullable', 'string', 'max:180'],
        ]);

        $normalized = Contact::normalizeNumber($validated['phone_number']);
        if (strlen($normalized) < 7) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid phone_number. Include country code without + (e.g. 919033802545).',
            ], 422);
        }

        $textContent = $validated['content'] ?? null;
        if (! empty($validated['template_id'])) {
            $template = MessageTemplate::findOrFail((int) $validated['template_id']);
            $textContent = $template->renderBody($validated['variables'] ?? []);
        }

        if (empty($textContent) && ! $request->hasFile('attachment') && empty($validated['media_base64'])) {
            return response()->json([
                'success' => false,
                'message' => 'Message content, template_id, attachment, or media_base64 is required.',
            ], 422);
        }

        [, $conversation] = $this->messageService->findOrCreateContactAndConversation(
            $normalized,
            $validated['name'] ?? null
        );

        if ($request->hasFile('attachment')) {
            $file = $request->file('attachment');
            $storedPath = $file->store('whatsapp-media', 'public');
            $absolutePath = Storage::disk('public')->path($storedPath);
            $mime = $file->getMimeType() ?: 'application/octet-stream';

            $message = $this->messageService->sendMedia(
                $conversation,
                $absolutePath,
                '/storage/'.$storedPath,
                $this->resolveMediaType($mime),
                $mime,
                $file->getClientOriginalName(),
                $textContent,
                ['origin' => 'public_api']
            );
        } elseif (! empty($validated['media_base64'])) {
            $rawBase64 = (string) $validated['media_base64'];
            $mime = $validated['media_mime'] ?? 'application/pdf';

            if (preg_match('/^data:([^;]+);base64,(.*)$/s', $rawBase64, $matches)) {
                $mime = $validated['media_mime'] ?? $matches[1];
                $rawBase64 = $matches[2];
            }

            $allowedMimes = [
                'application/pdf',
                'image/jpeg',
                'image/png',
                'image/webp',
                'image/gif',
                'video/mp4',
                'audio/mpeg',
                'audio/ogg',
                'text/plain',
                'text/csv',
                'application/msword',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'application/vnd.ms-excel',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            ];

            if (! in_array($mime, $allowedMimes, true)) {
                return response()->json([
                    'success' => false,
                    'message' => "Unsupported media_mime '{$mime}'. Allowed types include PDF, images, Office docs, CSV, MP4, MP3, OGG.",
                ], 422);
            }

            $binary = base64_decode($rawBase64, true);
            if ($binary === false || strlen($binary) === 0) {
                return response()->json([
                    'success' => false,
                    'message' => 'Invalid base64 payload in media_base64.',
                ], 422);
            }

            if (strlen($binary) > 16 * 1024 * 1024) {
                return response()->json([
                    'success' => false,
                    'message' => 'Decoded media file exceeds 16 MB limit.',
                ], 422);
            }

            $ext = match ($mime) {
                'application/pdf' => 'pdf',
                'image/jpeg' => 'jpg',
                'image/png' => 'png',
                'image/webp' => 'webp',
                'image/gif' => 'gif',
                'video/mp4' => 'mp4',
                'audio/mpeg' => 'mp3',
                'audio/ogg' => 'ogg',
                'text/csv' => 'csv',
                'text/plain' => 'txt',
                default => 'bin',
            };

            $safeName = $validated['media_filename']
                ? basename(preg_replace('/[^a-zA-Z0-9._-]/', '_', $validated['media_filename']))
                : Str::uuid().'.'.$ext;

            $storedPath = 'whatsapp-media/'.Str::uuid().'_'.$safeName;
            Storage::disk('public')->put($storedPath, $binary);
            $absolutePath = Storage::disk('public')->path($storedPath);

            $message = $this->messageService->sendMedia(
                $conversation,
                $absolutePath,
                '/storage/'.$storedPath,
                $this->resolveMediaType($mime),
                $mime,
                $safeName,
                $textContent,
                ['origin' => 'public_api_base64']
            );
        } else {
            $message = $this->messageService->sendText($conversation, (string) $textContent, ['origin' => 'public_api']);
        }

        $ok = $message->status !== 'failed';

        return response()->json([
            'success' => $ok,
            'data' => $this->formatMessage($message),
            'message' => $ok ? 'Message sent.' : ($message->error_message ?? 'Message failed to send.'),
        ], $ok ? 200 : 422);
    }

    public function messages(Request $request): JsonResponse
    {
        $query = Message::with('contact:id,name,whatsapp_number');

        if ($direction = $request->query('direction')) {
            $query->where('direction', $direction);
        }
        if ($status = $request->query('status')) {
            $query->where('status', $status);
        }
        if ($phone = $request->query('phone_number')) {
            $normalized = Contact::normalizeNumber((string) $phone);
            $query->whereHas('contact', fn ($q) => $q->where('whatsapp_number', $normalized));
        }

        $messages = $query->orderByDesc('id')->paginate(min(100, max(1, (int) $request->query('per_page', 30))));

        return response()->json(['success' => true, 'data' => $messages]);
    }

    public function messageStatus(int $id): JsonResponse
    {
        $message = Message::with('contact:id,name,whatsapp_number')->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $this->formatMessage($message, true),
        ]);
    }

    public function webhooks(): JsonResponse
    {
        $deliveries = WebhookDelivery::where('tenant_id', $this->tenantContext->id())
            ->orderByDesc('id')
            ->limit(50)
            ->get();

        return response()->json([
            'success' => true,
            'data' => $deliveries,
        ]);
    }

    public function getSettings(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => [
                'business_name' => (string) ApplicationSetting::getValue('business_name', $this->tenantContext->get()?->name ?? ''),
                'business_hours' => (string) ApplicationSetting::getValue('business_hours', 'Monday to Saturday, 9:00 AM - 7:00 PM'),
                'automation_enabled' => (bool) ApplicationSetting::getValue('automation_enabled', true),
                'away_mode_enabled' => (bool) ApplicationSetting::getValue('away_mode_enabled', false),
                'away_message' => (string) ApplicationSetting::getValue('away_message', "Thank you for reaching out, {{name}}. I'm currently busy and will get back to you shortly."),
                'away_cooldown_minutes' => (int) ApplicationSetting::getValue('away_cooldown_minutes', 30),
                'opt_out_keywords' => ApplicationSetting::getValue('opt_out_keywords', ['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'CANCEL']),
            ],
        ]);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'business_name' => ['sometimes', 'string', 'max:160'],
            'business_hours' => ['sometimes', 'nullable', 'string', 'max:255'],
            'automation_enabled' => ['sometimes', 'boolean'],
            'away_mode_enabled' => ['sometimes', 'boolean'],
            'away_message' => ['sometimes', 'string', 'max:2000'],
            'away_cooldown_minutes' => ['sometimes', 'integer', 'min:0', 'max:1440'],
            'opt_out_keywords' => ['sometimes', 'array'],
            'opt_out_keywords.*' => ['string', 'max:40'],
        ]);

        $groups = [
            'business_name' => 'business',
            'business_hours' => 'business',
            'automation_enabled' => 'automation',
            'away_mode_enabled' => 'automation',
            'away_message' => 'automation',
            'away_cooldown_minutes' => 'automation',
            'opt_out_keywords' => 'automation',
        ];

        foreach ($validated as $key => $val) {
            ApplicationSetting::setValue($key, $val ?? '', $groups[$key] ?? 'general', false);
        }

        return $this->getSettings();
    }

    public function setBusyMode(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'enabled' => ['required', 'boolean'],
            'message' => ['nullable', 'string', 'max:2000'],
            'cooldown_minutes' => ['sometimes', 'integer', 'min:0', 'max:1440'],
        ]);

        ApplicationSetting::setValue('away_mode_enabled', $validated['enabled'], 'automation', false);
        if (! empty($validated['message'])) {
            ApplicationSetting::setValue('away_message', $validated['message'], 'automation', false);
        }
        if (array_key_exists('cooldown_minutes', $validated)) {
            ApplicationSetting::setValue('away_cooldown_minutes', $validated['cooldown_minutes'], 'automation', false);
        }

        return $this->getSettings();
    }

    public function simulateAutomation(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'phone_number' => ['required', 'string', 'max:32'],
            'name' => ['nullable', 'string', 'max:160'],
            'content' => ['required', 'string', 'max:4096'],
            'send_real_reply' => ['sometimes', 'boolean'],
        ]);

        $normalized = Contact::normalizeNumber($validated['phone_number']);
        if (strlen($normalized) < 7) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid phone_number. Include country code without +.',
            ], 422);
        }

        if ($request->boolean('send_real_reply')) {
            $msg = $this->messageService->handleIncomingUpsert([
                'whatsapp_message_id' => 'SIM_'.Str::uuid(),
                'remote_jid' => $normalized.'@s.whatsapp.net',
                'phone_number' => $normalized,
                'from_me' => false,
                'push_name' => $validated['name'] ?? 'Test Customer',
                'type' => 'text',
                'content' => $validated['content'],
                'timestamp' => now()->toIso8601String(),
            ]);

            $replies = Message::where('conversation_id', $msg->conversation_id)
                ->where('direction', 'outgoing')
                ->where('id', '>', $msg->id)
                ->orderBy('id')
                ->get()
                ->map(fn (Message $m) => $this->formatMessage($m));

            return response()->json([
                'success' => true,
                'mode' => 'live',
                'data' => [
                    'incoming_message' => $this->formatMessage($msg),
                    'automated_replies' => $replies,
                ],
            ]);
        }

        // Dry-run evaluation: preview which rule / AI / busy reply would trigger
        $contentLower = mb_strtolower($validated['content']);
        $matchedRules = [];

        if ((bool) ApplicationSetting::getValue('automation_enabled', true)) {
            $rules = AutomationRule::where('is_active', true)->orderBy('priority')->orderBy('id')->get();
            foreach ($rules as $rule) {
                $cfg = $rule->trigger_config ?? [];
                $matched = match ($rule->trigger_type) {
                    'incoming_message', 'first_message', 'new_contact' => true,
                    'keyword_detected' => collect($cfg['keywords'] ?? [])
                        ->contains(fn ($kw) => $kw !== '' && str_contains($contentLower, mb_strtolower((string) $kw))),
                    default => false,
                };
                if ($matched) {
                    $matchedRules[] = [
                        'id' => $rule->id,
                        'name' => $rule->name,
                        'trigger_type' => $rule->trigger_type,
                        'actions' => $rule->actions,
                    ];
                    if ($rule->stop_on_match) {
                        break;
                    }
                }
            }
        }

        return response()->json([
            'success' => true,
            'mode' => 'dry_run',
            'data' => [
                'automation_enabled' => (bool) ApplicationSetting::getValue('automation_enabled', true),
                'matched_rules' => $matchedRules,
                'ai_fallback_would_run' => empty($matchedRules) && $this->aiAssistant->isEnabled(),
                'away_mode_would_run' => empty($matchedRules)
                    && ! $this->aiAssistant->isEnabled()
                    && (bool) ApplicationSetting::getValue('away_mode_enabled', false),
                'away_message_preview' => (string) ApplicationSetting::getValue('away_message', ''),
            ],
        ]);
    }

    protected function resolveMediaType(string $mime): string
    {
        return match (true) {
            str_starts_with($mime, 'image/') => 'image',
            str_starts_with($mime, 'video/') => 'video',
            str_starts_with($mime, 'audio/') => 'audio',
            default => 'document',
        };
    }

    protected function formatMessage(Message $message, bool $withContact = false): array
    {
        $data = [
            'id' => $message->id,
            'conversation_id' => $message->conversation_id,
            'contact_id' => $message->contact_id,
            'direction' => $message->direction,
            'type' => $message->type,
            'whatsapp_message_id' => $message->whatsapp_message_id,
            'remote_jid' => $message->remote_jid,
            'content' => $message->content,
            'media_mime' => $message->media_mime,
            'media_name' => $message->media_name,
            'status' => $message->status,
            'error_message' => $message->error_message,
            'sent_at' => $message->sent_at?->toIso8601String(),
            'updated_at' => $message->updated_at?->toIso8601String(),
        ];

        if ($withContact && $message->relationLoaded('contact') && $message->contact) {
            $data['contact'] = [
                'id' => $message->contact->id,
                'name' => $message->contact->name,
                'whatsapp_number' => $message->contact->whatsapp_number,
            ];
        }

        return $data;
    }
}

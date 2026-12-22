<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ApplicationSetting;
use App\Models\AuditLog;
use App\Models\Contact;
use App\Models\Message;
use App\Models\Tenant;
use App\Models\WebhookDelivery;
use App\Models\WhatsappConnection;
use App\Services\WhatsAppGatewayService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class TenantController extends Controller
{
    public function __construct(
        protected WhatsAppGatewayService $gateway
    ) {}

    public function index(): JsonResponse
    {
        $tenants = Tenant::with('whatsappConnection')
            ->orderBy('id')
            ->get()
            ->map(fn (Tenant $t) => $this->formatTenant($t));

        return response()->json([
            'success' => true,
            'data' => $tenants,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'email' => ['nullable', 'email', 'max:160'],
            'whatsapp_number' => ['required', 'string', 'max:32'],
            'webhook_url' => ['nullable', 'url', 'max:500'],
            'rate_limit_per_minute' => ['sometimes', 'integer', 'min:1', 'max:600'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $normalizedNumber = Contact::normalizeNumber($validated['whatsapp_number']);
        if (strlen($normalizedNumber) < 7) {
            return response()->json([
                'success' => false,
                'message' => 'Please enter a valid WhatsApp mobile number including country code (e.g. 919876543210).',
            ], 422);
        }

        if ($this->isNumberTaken($normalizedNumber)) {
            return response()->json([
                'success' => false,
                'message' => "The WhatsApp number +{$normalizedNumber} is already assigned to another account. One mobile number can only belong to one account.",
            ], 422);
        }

        $keyPair = Tenant::makeApiKeyPair();
        $webhookPair = Tenant::makeWebhookSecretPair();

        $baseSlug = Str::slug($validated['name']) ?: 'customer';
        $slug = $baseSlug.'-'.Str::lower(Str::random(6));

        $tenant = DB::transaction(function () use ($validated, $normalizedNumber, $keyPair, $webhookPair, $slug) {
            $tenant = Tenant::create([
                'name' => $validated['name'],
                'slug' => $slug,
                'email' => $validated['email'] ?? null,
                'whatsapp_number' => $normalizedNumber,
                'status' => 'active',
                'api_key_prefix' => $keyPair['prefix'],
                'api_key_hash' => $keyPair['hash'],
                'api_key_encrypted' => $keyPair['encrypted'],
                'webhook_url' => $validated['webhook_url'] ?? null,
                'webhook_secret' => $webhookPair['encrypted'],
                'rate_limit_per_minute' => $validated['rate_limit_per_minute'] ?? 60,
                'notes' => $validated['notes'] ?? null,
            ]);

            WhatsappConnection::create([
                'tenant_id' => $tenant->id,
                'account_key' => $tenant->accountKey(),
                'status' => 'disconnected',
            ]);

            ApplicationSetting::setValue('business_name', $tenant->name, 'business', false, $tenant->id);
            ApplicationSetting::setValue('automation_enabled', true, 'automation', false, $tenant->id);
            ApplicationSetting::setValue('opt_out_keywords', ['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'CANCEL'], 'automation', false, $tenant->id);

            return $tenant;
        });

        AuditLog::record('tenant.created', Tenant::class, $tenant->id, [
            'name' => $tenant->name,
            'whatsapp_number' => $normalizedNumber,
        ], $request);

        return response()->json([
            'success' => true,
            'data' => [
                'tenant' => $this->formatTenant($tenant->load('whatsappConnection')),
                'api_secret_key' => $keyPair['plain'],
                'webhook_secret' => $webhookPair['plain'],
            ],
            'message' => 'Customer created. Copy the API secret key now—it will not be shown again.',
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $tenant = Tenant::with('whatsappConnection')->findOrFail($id);

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:160'],
            'email' => ['nullable', 'email', 'max:160'],
            'whatsapp_number' => ['sometimes', 'nullable', 'string', 'max:32'],
            'status' => ['sometimes', 'in:active,suspended'],
            'workflows_enabled' => ['sometimes', 'boolean'],
            'webhook_url' => ['nullable', 'url', 'max:500'],
            'rate_limit_per_minute' => ['sometimes', 'integer', 'min:1', 'max:600'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        if (array_key_exists('whatsapp_number', $validated)) {
            $raw = trim((string) ($validated['whatsapp_number'] ?? ''));
            if ($raw === '' && $tenant->slug !== 'default') {
                return response()->json([
                    'success' => false,
                    'message' => 'Customer WhatsApp mobile number is required.',
                ], 422);
            }

            if ($raw !== '') {
                $normalizedNumber = Contact::normalizeNumber($raw);
                if (strlen($normalizedNumber) < 7) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Please enter a valid WhatsApp mobile number including country code.',
                    ], 422);
                }

                if ($this->isNumberTaken($normalizedNumber, $tenant->id)) {
                    return response()->json([
                        'success' => false,
                        'message' => "The WhatsApp number +{$normalizedNumber} is already assigned to another account. One mobile number can only belong to one account.",
                    ], 422);
                }

                $conn = $tenant->whatsappConnection;
                if ($conn && $conn->status === 'connected' && $conn->phone_number && $conn->phone_number !== $normalizedNumber) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Disconnect/logout the active WhatsApp session before changing this account’s mobile number.',
                    ], 422);
                }

                $validated['whatsapp_number'] = $normalizedNumber;
            } else {
                $validated['whatsapp_number'] = null;
            }
        }

        if ($tenant->slug === 'default' && ($validated['status'] ?? 'active') === 'suspended') {
            return response()->json([
                'success' => false,
                'message' => 'The default workspace cannot be suspended.',
            ], 422);
        }

        $tenant->update($validated);
        AuditLog::record('tenant.updated', Tenant::class, $tenant->id, array_keys($validated), $request);

        return response()->json([
            'success' => true,
            'data' => $this->formatTenant($tenant->fresh('whatsappConnection')),
        ]);
    }

    public function rotateApiKey(Request $request, int $id): JsonResponse
    {
        $tenant = Tenant::findOrFail($id);
        $keyPair = Tenant::makeApiKeyPair();

        $tenant->update([
            'api_key_prefix' => $keyPair['prefix'],
            'api_key_hash' => $keyPair['hash'],
            'api_key_encrypted' => $keyPair['encrypted'],
        ]);

        AuditLog::record('tenant.api_key_rotated', Tenant::class, $tenant->id, [], $request);

        return response()->json([
            'success' => true,
            'data' => [
                'tenant' => $this->formatTenant($tenant->fresh('whatsappConnection')),
                'api_secret_key' => $keyPair['plain'],
            ],
            'message' => 'API secret key rotated. The previous key is immediately invalid.',
        ]);
    }

    public function revealApiKey(Request $request, int $id): JsonResponse
    {
        $tenant = Tenant::findOrFail($id);
        $plain = $tenant->plainApiKey();

        if (! $plain) {
            return response()->json([
                'success' => false,
                'message' => 'This legacy key cannot be retrieved. Click Rotate Key once to generate a copyable secret key.',
            ], 422);
        }

        AuditLog::record('tenant.api_key_copied', Tenant::class, $tenant->id, [], $request);

        return response()->json([
            'success' => true,
            'data' => [
                'api_secret_key' => $plain,
            ],
        ]);
    }

    public function rotateWebhookSecret(Request $request, int $id): JsonResponse
    {
        $tenant = Tenant::findOrFail($id);
        $pair = Tenant::makeWebhookSecretPair();

        $tenant->update([
            'webhook_secret' => $pair['encrypted'],
        ]);

        AuditLog::record('tenant.webhook_secret_rotated', Tenant::class, $tenant->id, [], $request);

        return response()->json([
            'success' => true,
            'data' => [
                'webhook_secret' => $pair['plain'],
            ],
            'message' => 'Webhook signing secret rotated.',
        ]);
    }

    public function webhooks(int $id): JsonResponse
    {
        $tenant = Tenant::findOrFail($id);
        $deliveries = WebhookDelivery::where('tenant_id', $tenant->id)
            ->orderByDesc('id')
            ->limit(30)
            ->get();

        return response()->json([
            'success' => true,
            'data' => $deliveries,
        ]);
    }

    public function postmanCollection(Request $request): JsonResponse
    {
        $path = base_path('../whatsapp-saas-api.postman_collection.json');
        if (! file_exists($path)) {
            return response()->json([
                'success' => false,
                'message' => 'Postman collection file not found.',
            ], 404);
        }

        $json = json_decode((string) file_get_contents($path), true);
        if (is_array($json) && isset($json['variable'][0]['key']) && $json['variable'][0]['key'] === 'base_url') {
            $json['variable'][0]['value'] = $request->getSchemeAndHttpHost();
        }

        return response()->json($json, 200, [
            'Content-Disposition' => 'attachment; filename="whatsapp-saas-api.postman_collection.json"',
        ]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $tenant = Tenant::findOrFail($id);
        if ($tenant->slug === 'default' || $tenant->id === 1) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete the default workspace.',
            ], 422);
        }

        try {
            $this->gateway->disconnect(true, $tenant->accountKey());
        } catch (\Throwable) {
            // proceed with soft delete even if node service is offline
        }

        // Free up the unique mobile number when deleting a customer account
        $tenant->update(['whatsapp_number' => null]);
        $tenant->delete();
        AuditLog::record('tenant.deleted', Tenant::class, $tenant->id, [], $request);

        return response()->json([
            'success' => true,
            'message' => 'Customer workspace deleted.',
        ]);
    }

    protected function isNumberTaken(string $normalizedNumber, ?int $ignoreTenantId = null): bool
    {
        $tenantConflict = Tenant::query()
            ->when($ignoreTenantId, fn ($q) => $q->where('id', '!=', $ignoreTenantId))
            ->where('whatsapp_number', $normalizedNumber)
            ->exists();

        if ($tenantConflict) {
            return true;
        }

        return WhatsappConnection::query()
            ->when($ignoreTenantId, fn ($q) => $q->where('tenant_id', '!=', $ignoreTenantId))
            ->where('phone_number', $normalizedNumber)
            ->where('status', 'connected')
            ->exists();
    }

    protected function formatTenant(Tenant $t): array
    {
        return [
            'id' => $t->id,
            'name' => $t->name,
            'slug' => $t->slug,
            'account_key' => $t->accountKey(),
            'email' => $t->email,
            'whatsapp_number' => $t->whatsapp_number,
            'status' => $t->status,
            'workflows_enabled' => (bool) $t->workflows_enabled,
            'api_key_prefix' => $t->api_key_prefix,
            'has_copyable_key' => ! empty($t->api_key_encrypted),
            'webhook_url' => $t->webhook_url,
            'has_webhook_secret' => ! empty($t->webhook_secret),
            'rate_limit_per_minute' => $t->rate_limit_per_minute,
            'last_api_used_at' => $t->last_api_used_at?->toIso8601String(),
            'notes' => $t->notes,
            'created_at' => $t->created_at?->toIso8601String(),
            'whatsapp' => $t->whatsappConnection ? [
                'status' => $t->whatsappConnection->status,
                'phone_number' => $t->whatsappConnection->phone_number,
                'display_name' => $t->whatsappConnection->display_name,
                'last_connected_at' => $t->whatsappConnection->last_connected_at?->toIso8601String(),
            ] : null,
            'stats' => [
                'contacts' => Contact::withoutGlobalScope('tenant')->where('tenant_id', $t->id)->count(),
                'messages' => Message::withoutGlobalScope('tenant')->where('tenant_id', $t->id)->count(),
            ],
        ];
    }
}

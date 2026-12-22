<?php

namespace App\Services;

use App\Models\ApplicationSetting;
use App\Models\CampaignRecipient;
use App\Models\Contact;
use App\Models\ContactConsent;
use App\Models\Conversation;
use App\Models\Message;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class MessageService
{
    public function __construct(
        protected WhatsAppGatewayService $gateway
    ) {}

    public function findOrCreateContactAndConversation(string $phoneOrJid, ?string $pushName = null): array
    {
        $normalized = Contact::normalizeNumber($phoneOrJid);
        $remoteJid = str_contains($phoneOrJid, '@') ? $phoneOrJid : $normalized.'@s.whatsapp.net';

        $contact = Contact::withTrashed()->where('whatsapp_number', $normalized)->first();
        $isNewContact = false;

        if (! $contact) {
            $contact = Contact::create([
                'name' => $pushName ?: $normalized,
                'whatsapp_number' => $normalized,
                'source' => 'whatsapp_incoming',
                'consent_status' => 'opted_in',
                'consent_source' => 'inbound_whatsapp_message',
                'consent_timestamp' => now(),
            ]);

            ContactConsent::create([
                'contact_id' => $contact->id,
                'status' => 'opted_in',
                'source' => 'inbound_whatsapp_message',
                'consented_at' => now(),
                'notes' => 'Customer initiated contact via WhatsApp.',
            ]);

            $isNewContact = true;
        } else {
            if ($contact->trashed()) {
                $contact->restore();
            }
            if ($pushName && ($contact->name === $contact->whatsapp_number || empty($contact->name))) {
                $contact->update(['name' => $pushName]);
            }
        }

        $conversation = Conversation::withTrashed()->where('remote_jid', $remoteJid)->first();
        $isFirstConversation = false;

        if (! $conversation) {
            $conversation = Conversation::create([
                'contact_id' => $contact->id,
                'remote_jid' => $remoteJid,
                'status' => 'open',
                'unread_count' => 0,
            ]);
            $isFirstConversation = true;
        } elseif ($conversation->trashed()) {
            $conversation->restore();
        }

        return [$contact, $conversation, $isNewContact, $isFirstConversation];
    }

    public function sendText(Conversation $conversation, string $content, array $metadata = []): Message
    {
        $contact = $conversation->contact;

        $message = DB::transaction(function () use ($conversation, $contact, $content, $metadata) {
            $msg = Message::create([
                'conversation_id' => $conversation->id,
                'contact_id' => $contact->id,
                'direction' => 'outgoing',
                'type' => 'text',
                'remote_jid' => $conversation->remote_jid,
                'content' => $content,
                'status' => 'pending',
                'metadata' => $metadata,
                'sent_at' => now(),
            ]);

            $conversation->update([
                'last_message_preview' => Str::limit($content, 120),
                'last_message_at' => $msg->sent_at,
            ]);

            return $msg;
        });

        try {
            $result = $this->gateway->sendText($conversation->remote_jid, $content);
            $message->update([
                'whatsapp_message_id' => $result['whatsapp_message_id'] ?? null,
                'status' => $result['status'] ?? 'sent',
            ]);
        } catch (\Throwable $e) {
            $message->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
            ]);
        }

        return $message->fresh();
    }

    public function sendToPhone(string $phoneNumber, string $content, ?string $name = null): Message
    {
        $normalized = Contact::normalizeNumber($phoneNumber);
        $remoteJid = $normalized.'@s.whatsapp.net';

        $contact = Contact::withTrashed()->where('whatsapp_number', $normalized)->first();
        if (! $contact) {
            $contact = Contact::create([
                'name' => $name ?: $normalized,
                'whatsapp_number' => $normalized,
                'source' => 'manual',
                'consent_status' => 'pending',
            ]);
        } elseif ($contact->trashed()) {
            $contact->restore();
        }

        $conversation = Conversation::firstOrCreate(
            ['remote_jid' => $remoteJid],
            [
                'contact_id' => $contact->id,
                'status' => 'open',
                'unread_count' => 0,
            ]
        );

        return $this->sendText($conversation, $content, ['origin' => 'direct_send']);
    }

    public function sendMedia(
        Conversation $conversation,
        string $absolutePath,
        string $publicRelativePath,
        string $mediaType,
        ?string $mimetype = null,
        ?string $fileName = null,
        ?string $caption = null,
        array $metadata = []
    ): Message {
        $contact = $conversation->contact;
        $preview = $caption ?: '['.ucfirst($mediaType).($fileName ? ': '.$fileName : '').']';

        $message = DB::transaction(function () use ($conversation, $contact, $mediaType, $publicRelativePath, $mimetype, $fileName, $caption, $preview, $metadata) {
            $msg = Message::create([
                'conversation_id' => $conversation->id,
                'contact_id' => $contact->id,
                'direction' => 'outgoing',
                'type' => $mediaType,
                'remote_jid' => $conversation->remote_jid,
                'content' => $caption,
                'media_path' => $publicRelativePath,
                'media_mime' => $mimetype,
                'media_name' => $fileName,
                'status' => 'pending',
                'metadata' => $metadata,
                'sent_at' => now(),
            ]);

            $conversation->update([
                'last_message_preview' => Str::limit($preview, 120),
                'last_message_at' => $msg->sent_at,
            ]);

            return $msg;
        });

        try {
            $result = $this->gateway->sendMedia(
                $conversation->remote_jid,
                $absolutePath,
                $mediaType,
                $mimetype,
                $fileName,
                $caption
            );

            $message->update([
                'whatsapp_message_id' => $result['whatsapp_message_id'] ?? null,
                'status' => $result['status'] ?? 'sent',
            ]);
        } catch (\Throwable $e) {
            $message->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
            ]);
        }

        return $message->fresh();
    }

    public function handleIncomingUpsert(array $payload): ?Message
    {
        $whatsappMessageId = $payload['whatsapp_message_id'] ?? null;
        if ($whatsappMessageId && Message::where('whatsapp_message_id', $whatsappMessageId)->exists()) {
            return null;
        }

        $remoteJid = (string) ($payload['remote_jid'] ?? '');
        $phoneOrJid = (string) ($payload['phone_number'] ?? $remoteJid);
        if ($remoteJid === '' || str_ends_with($remoteJid, '@g.us')) {
            // Skip group chats unless explicitly supported in future
            if ($remoteJid === '') {
                return null;
            }
        }

        $fromMe = (bool) ($payload['from_me'] ?? false);
        $pushName = $payload['push_name'] ?? null;
        $type = $payload['type'] ?? 'text';
        $content = (string) ($payload['content'] ?? '');
        $timestamp = ! empty($payload['timestamp']) ? \Carbon\Carbon::parse($payload['timestamp']) : now();

        [$message, $contact, $conversation, $isNewContact, $isFirstConversation] = DB::transaction(
            function () use ($remoteJid, $phoneOrJid, $pushName, $fromMe, $type, $whatsappMessageId, $content, $payload, $timestamp) {
                [$contact, $conversation, $isNewContact, $isFirstConversation] = $this->findOrCreateContactAndConversation(
                    $remoteJid ?: $phoneOrJid,
                    $fromMe ? null : $pushName
                );

                // Re-check inside transaction to avoid race condition duplicates
                if ($whatsappMessageId && Message::where('whatsapp_message_id', $whatsappMessageId)->exists()) {
                    return [null, $contact, $conversation, false, false];
                }

                $msg = Message::create([
                    'conversation_id' => $conversation->id,
                    'contact_id' => $contact->id,
                    'direction' => $fromMe ? 'outgoing' : 'incoming',
                    'type' => $type,
                    'whatsapp_message_id' => $whatsappMessageId,
                    'remote_jid' => $conversation->remote_jid,
                    'content' => $content,
                    'media_mime' => $payload['media']['mimetype'] ?? null,
                    'media_name' => $payload['media']['fileName'] ?? null,
                    'status' => $fromMe ? 'sent' : 'delivered',
                    'metadata' => ['media' => $payload['media'] ?? null, 'synced_from_phone' => $fromMe],
                    'sent_at' => $timestamp,
                ]);

                $preview = $content !== '' ? $content : '['.ucfirst($type).']';
                $convUpdate = [
                    'last_message_preview' => Str::limit($preview, 120),
                    'last_message_at' => $timestamp,
                ];

                if (! $fromMe) {
                    $convUpdate['unread_count'] = $conversation->unread_count + 1;
                    if ($conversation->status === 'resolved') {
                        $convUpdate['status'] = 'open';
                    }
                }

                $conversation->update($convUpdate);

                return [$msg, $contact, $conversation, $isNewContact, $isFirstConversation];
            }
        );

        if (! $message || $fromMe) {
            return $message;
        }

        // Global opt-out handling
        if ($this->processOptOutIfRequested($contact, $conversation, $content)) {
            return $message;
        }

        // Trigger automation / AI engine if available and conversation is not under human takeover
        if (class_exists(AutomationEngine::class) && ! $conversation->human_takeover) {
            app(AutomationEngine::class)->handleIncomingMessage($message, $contact, $conversation, $isNewContact, $isFirstConversation);
        }

        return $message;
    }

    protected function processOptOutIfRequested(Contact $contact, Conversation $conversation, string $content): bool
    {
        $normalizedText = strtoupper(trim($content));
        if ($normalizedText === '') {
            return false;
        }

        $keywords = ApplicationSetting::getValue('opt_out_keywords', ['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'CANCEL']);
        $keywords = array_map(fn ($k) => strtoupper(trim((string) $k)), is_array($keywords) ? $keywords : []);

        if (! in_array($normalizedText, $keywords, true)) {
            return false;
        }

        DB::transaction(function () use ($contact) {
            $contact->update([
                'consent_status' => 'opted_out',
                'consent_source' => 'whatsapp_opt_out_keyword',
                'opted_out_at' => now(),
            ]);

            ContactConsent::create([
                'contact_id' => $contact->id,
                'status' => 'opted_out',
                'source' => 'whatsapp_opt_out_keyword',
                'revoked_at' => now(),
                'notes' => 'Customer replied with opt-out keyword.',
            ]);

            // Mark any queued campaign messages for this contact as skipped
            CampaignRecipient::where('contact_id', $contact->id)
                ->where('status', 'queued')
                ->update(['status' => 'skipped_opt_out', 'last_error' => 'Contact opted out']);
        });

        $this->sendText(
            $conversation,
            'You have been unsubscribed from automated and marketing messages. Reply START if you ever wish to opt back in.',
            ['origin' => 'global_opt_out']
        );

        return true;
    }

    public function handleStatusUpdate(array $payload): ?Message
    {
        $whatsappMessageId = $payload['whatsapp_message_id'] ?? null;
        $newStatus = $payload['status'] ?? null;
        if (! $whatsappMessageId || ! $newStatus) {
            return null;
        }

        $message = Message::where('whatsapp_message_id', $whatsappMessageId)->first();
        if (! $message) {
            return null;
        }

        $order = ['pending' => 1, 'sent' => 2, 'delivered' => 3, 'read' => 4, 'failed' => 5];
        $currentRank = $order[$message->status] ?? 0;
        $nextRank = $order[$newStatus] ?? 0;

        if ($nextRank > $currentRank || $newStatus === 'failed') {
            $message->update(['status' => $newStatus]);

            $recipient = CampaignRecipient::where('message_id', $message->id)->first();
            if ($recipient) {
                $updates = ['status' => $newStatus];
                if ($newStatus === 'delivered' && ! $recipient->delivered_at) {
                    $updates['delivered_at'] = now();
                }
                if ($newStatus === 'read') {
                    if (! $recipient->delivered_at) {
                        $updates['delivered_at'] = now();
                    }
                    $updates['read_at'] = now();
                }
                $recipient->update($updates);
                $recipient->campaign?->refreshCounters();
            }
        }

        return $message;
    }
}

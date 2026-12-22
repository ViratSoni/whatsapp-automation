<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\MessageService;
use App\Services\TenantContext;
use App\Services\WebhookDispatcher;
use App\Services\WhatsAppGatewayService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class InternalWhatsAppWebhookController extends Controller
{
    public function __construct(
        protected WhatsAppGatewayService $gateway,
        protected MessageService $messageService,
        protected TenantContext $tenantContext,
        protected WebhookDispatcher $webhookDispatcher
    ) {}

    public function handle(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'event' => ['required', 'string', 'max:64'],
            'payload' => ['required', 'array'],
            'timestamp' => ['nullable', 'string'],
        ]);

        $event = $validated['event'];
        $payload = $validated['payload'];
        $accountKey = (string) ($payload['account_key'] ?? 'default');
        $connection = $this->gateway->resolveConnection($accountKey);
        $tenantId = (int) ($connection->tenant_id ?? 1);

        $result = $this->tenantContext->runWithTenant($tenantId, function () use ($event, $payload, $tenantId) {
            if ($event === 'connection.update') {
                $synced = $this->gateway->syncConnectionState($payload);
                $this->webhookDispatcher->dispatchForTenant($tenantId, 'session.update', [
                    'status' => $synced['status'],
                    'phone_number' => $synced['phone_number'],
                    'display_name' => $synced['display_name'],
                ]);

                return $synced;
            }

            if ($event === 'messages.upsert') {
                $msg = $this->messageService->handleIncomingUpsert($payload);
                if ($msg && $msg->direction === 'incoming') {
                    $this->webhookDispatcher->dispatchForTenant($tenantId, 'message.received', [
                        'id' => $msg->id,
                        'whatsapp_message_id' => $msg->whatsapp_message_id,
                        'from' => $msg->contact?->whatsapp_number,
                        'name' => $msg->contact?->name,
                        'type' => $msg->type,
                        'content' => $msg->content,
                        'sent_at' => $msg->sent_at?->toIso8601String(),
                    ]);
                }

                return $msg?->only(['id', 'whatsapp_message_id', 'direction']);
            }

            if ($event === 'messages.update') {
                $msg = $this->messageService->handleStatusUpdate($payload);
                if ($msg) {
                    $this->webhookDispatcher->dispatchForTenant($tenantId, 'message.status', [
                        'id' => $msg->id,
                        'whatsapp_message_id' => $msg->whatsapp_message_id,
                        'status' => $msg->status,
                    ]);
                }

                return $msg?->only(['id', 'whatsapp_message_id', 'status']);
            }

            return null;
        });

        return response()->json([
            'success' => true,
            'event' => $event,
            'data' => $result,
        ]);
    }
}

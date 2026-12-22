<?php

namespace App\Jobs;

use App\Models\Tenant;
use App\Models\WebhookDelivery;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class DeliverTenantWebhookJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public array $backoff = [10, 60, 300];

    public function __construct(
        public int $tenantId,
        public string $event,
        public array $payload
    ) {}

    public function handle(): void
    {
        $tenant = Tenant::find($this->tenantId);
        if (! $tenant || $tenant->status !== 'active' || empty($tenant->webhook_url)) {
            return;
        }

        $body = json_encode([
            'event' => $this->event,
            'tenant_id' => $tenant->id,
            'timestamp' => now()->toIso8601String(),
            'data' => $this->payload,
        ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

        $headers = [
            'Content-Type' => 'application/json',
            'X-Webhook-Event' => $this->event,
            'User-Agent' => 'WhatsAppAutomation-Webhook/1.0',
        ];

        $secret = $tenant->plainWebhookSecret();
        if ($secret) {
            $headers['X-Webhook-Signature'] = 'sha256='.hash_hmac('sha256', (string) $body, $secret);
        }

        $delivery = WebhookDelivery::create([
            'tenant_id' => $tenant->id,
            'event' => $this->event,
            'url' => $tenant->webhook_url,
            'status' => 'pending',
            'attempts' => $this->attempts(),
        ]);

        try {
            $response = Http::withHeaders($headers)
                ->timeout(10)
                ->withBody((string) $body, 'application/json')
                ->post($tenant->webhook_url);

            if ($response->successful()) {
                $delivery->update([
                    'status' => 'delivered',
                    'http_status' => $response->status(),
                ]);

                return;
            }

            $delivery->update([
                'status' => 'failed',
                'http_status' => $response->status(),
                'error_message' => Str::limit($response->body(), 400),
            ]);
        } catch (\Throwable $e) {
            $delivery->update([
                'status' => 'failed',
                'error_message' => Str::limit($e->getMessage(), 400),
            ]);
        }
    }
}

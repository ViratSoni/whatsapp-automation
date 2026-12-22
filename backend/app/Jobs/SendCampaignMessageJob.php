<?php

namespace App\Jobs;

use App\Models\Campaign;
use App\Models\CampaignRecipient;
use App\Services\MessageService;
use App\Services\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

class SendCampaignMessageJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public array $backoff = [15, 60, 180];

    public function __construct(
        public int $campaignRecipientId
    ) {}

    public function handle(MessageService $messageService, TenantContext $tenantContext): void
    {
        $recipient = CampaignRecipient::with([
            'campaign' => fn ($q) => $q->withoutGlobalScope('tenant'),
            'contact' => fn ($q) => $q->withoutGlobalScope('tenant'),
        ])->find($this->campaignRecipientId);

        if (! $recipient || ! $recipient->campaign || ! $recipient->contact) {
            return;
        }

        $tenantId = (int) ($recipient->campaign->tenant_id ?? 1);

        $tenantContext->runWithTenant($tenantId, function () use ($recipient, $messageService) {
            $campaign = $recipient->campaign;
            $contact = $recipient->contact;

            if ($campaign->status !== 'running') {
                return;
            }

            if ($recipient->status !== 'queued' && $recipient->status !== 'processing') {
                return;
            }

            if ($contact->consent_status !== 'opted_in') {
                $recipient->update([
                    'status' => 'skipped_opt_out',
                    'last_error' => 'Contact is not opted in.',
                ]);
                $campaign->refreshCounters();
                $this->finalizeIfDone($campaign);

                return;
            }

            $recipient->update([
                'status' => 'processing',
                'attempts' => $recipient->attempts + 1,
            ]);

            $conversation = $contact->conversations()->first();
            if (! $conversation) {
                [, $conversation] = $messageService->findOrCreateContactAndConversation($contact->whatsapp_number, $contact->name);
            }

            $body = $this->render($campaign->message_body, [
                'name' => $contact->name ?: $contact->whatsapp_number,
                'phone' => $contact->whatsapp_number,
                'company' => $contact->company ?? '',
                'email' => $contact->email ?? '',
            ]);

            $message = $messageService->sendText($conversation, $body, [
                'origin' => 'campaign',
                'campaign_id' => $campaign->id,
            ]);

            if ($message->status === 'failed') {
                $recipient->update([
                    'message_id' => $message->id,
                    'status' => 'failed',
                    'last_error' => $message->error_message,
                ]);
            } else {
                $recipient->update([
                    'message_id' => $message->id,
                    'status' => 'sent',
                    'sent_at' => now(),
                    'last_error' => null,
                ]);
            }

            $campaign->refreshCounters();
            $this->finalizeIfDone($campaign);
        });
    }

    public function failed(?Throwable $exception): void
    {
        $recipient = CampaignRecipient::with([
            'campaign' => fn ($q) => $q->withoutGlobalScope('tenant'),
        ])->find($this->campaignRecipientId);

        if (! $recipient) {
            return;
        }

        $recipient->update([
            'status' => 'failed',
            'last_error' => $exception?->getMessage() ?? 'Job failed.',
        ]);

        if ($recipient->campaign) {
            $recipient->campaign->refreshCounters();
            $this->finalizeIfDone($recipient->campaign);
        }
    }

    protected function finalizeIfDone(Campaign $campaign): void
    {
        $campaign->refresh();
        if ($campaign->status === 'running' && $campaign->queued_count === 0) {
            $campaign->update([
                'status' => 'completed',
                'completed_at' => now(),
            ]);
        }
    }

    protected function render(string $template, array $vars): string
    {
        foreach ($vars as $key => $value) {
            $template = str_replace('{{'.$key.'}}', (string) $value, $template);
        }

        return $template;
    }
}

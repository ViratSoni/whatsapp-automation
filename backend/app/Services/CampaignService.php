<?php

namespace App\Services;

use App\Jobs\SendCampaignMessageJob;
use App\Models\Campaign;
use App\Models\CampaignRecipient;
use App\Models\Contact;
use Illuminate\Support\Facades\DB;

class CampaignService
{
    public function createCampaign(array $data, ?int $userId = null): Campaign
    {
        return DB::transaction(function () use ($data, $userId) {
            $query = Contact::query()->where('consent_status', 'opted_in');

            if (! empty($data['contact_ids'])) {
                $query->whereIn('id', $data['contact_ids']);
            } elseif (! empty($data['filter_tags'])) {
                $tagIds = $data['filter_tags'];
                $query->whereHas('tags', fn ($tq) => $tq->whereIn('tags.id', $tagIds));
            }

            $contacts = $query->get();

            $scheduledAt = ! empty($data['scheduled_at']) ? \Carbon\Carbon::parse($data['scheduled_at']) : null;
            $status = $scheduledAt && $scheduledAt->isFuture() ? 'scheduled' : 'draft';

            $campaign = Campaign::create([
                'name' => $data['name'],
                'message_template_id' => $data['message_template_id'] ?? null,
                'message_body' => $data['message_body'],
                'status' => $status,
                'filter_tags' => $data['filter_tags'] ?? null,
                'rate_limit_per_minute' => max(1, min(60, (int) ($data['rate_limit_per_minute'] ?? 20))),
                'scheduled_at' => $scheduledAt,
                'total_recipients' => $contacts->count(),
                'queued_count' => $contacts->count(),
                'created_by' => $userId,
            ]);

            foreach ($contacts as $contact) {
                CampaignRecipient::create([
                    'campaign_id' => $campaign->id,
                    'contact_id' => $contact->id,
                    'status' => 'queued',
                ]);
            }

            if (! empty($data['start_immediately']) && $status === 'draft' && $contacts->isNotEmpty()) {
                $this->start($campaign);
            }

            return $campaign->fresh();
        });
    }

    public function start(Campaign $campaign): Campaign
    {
        if (in_array($campaign->status, ['cancelled', 'completed'], true)) {
            return $campaign;
        }

        $campaign->update([
            'status' => 'running',
            'started_at' => $campaign->started_at ?? now(),
        ]);

        $queuedRecipients = $campaign->recipients()
            ->where('status', 'queued')
            ->orderBy('id')
            ->get();

        if ($queuedRecipients->isEmpty()) {
            $campaign->update([
                'status' => 'completed',
                'completed_at' => now(),
            ]);

            return $campaign->fresh();
        }

        $perMinute = max(1, (int) $campaign->rate_limit_per_minute);
        $intervalSeconds = 60 / $perMinute;

        foreach ($queuedRecipients as $index => $recipient) {
            $delaySeconds = (int) floor($index * $intervalSeconds);
            SendCampaignMessageJob::dispatch($recipient->id)
                ->delay(now()->addSeconds($delaySeconds));
        }

        return $campaign->fresh();
    }

    public function pause(Campaign $campaign): Campaign
    {
        if ($campaign->status === 'running' || $campaign->status === 'scheduled') {
            $campaign->update(['status' => 'paused']);
        }

        return $campaign->fresh();
    }

    public function resume(Campaign $campaign): Campaign
    {
        if ($campaign->status === 'paused') {
            return $this->start($campaign);
        }

        return $campaign;
    }

    public function cancel(Campaign $campaign): Campaign
    {
        if (! in_array($campaign->status, ['completed', 'cancelled'], true)) {
            $campaign->update(['status' => 'cancelled']);
            $campaign->recipients()
                ->where('status', 'queued')
                ->update(['status' => 'failed', 'last_error' => 'Campaign cancelled.']);
            $campaign->refreshCounters();
        }

        return $campaign->fresh();
    }
}

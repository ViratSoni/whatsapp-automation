<?php

use App\Models\AutomationExecution;
use App\Models\AutomationRule;
use App\Models\Campaign;
use App\Models\Contact;
use App\Services\AutomationEngine;
use App\Services\CampaignService;
use App\Services\TenantContext;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('campaigns:dispatch-due', function (CampaignService $campaignService, TenantContext $tenantContext) {
    $dueCampaigns = Campaign::withoutGlobalScope('tenant')
        ->where('status', 'scheduled')
        ->whereNotNull('scheduled_at')
        ->where('scheduled_at', '<=', now())
        ->get();

    foreach ($dueCampaigns as $campaign) {
        $tenantContext->runWithTenant((int) ($campaign->tenant_id ?? 1), function () use ($campaignService, $campaign) {
            $campaignService->start($campaign);
        });
        $this->info("Dispatched scheduled campaign #{$campaign->id}: {$campaign->name}");
    }
})->purpose('Dispatch scheduled WhatsApp campaigns whose scheduled_at has arrived');

Artisan::command('automations:run-scheduled', function (AutomationEngine $engine, TenantContext $tenantContext) {
    $nowHm = now()->format('H:i');
    $rules = AutomationRule::withoutGlobalScope('tenant')
        ->where('is_active', true)
        ->where('trigger_type', 'scheduled_time')
        ->get();

    foreach ($rules as $rule) {
        $targetTime = $rule->trigger_config['time'] ?? null;
        if ($targetTime !== $nowHm) {
            continue;
        }

        $tenantContext->runWithTenant((int) ($rule->tenant_id ?? 1), function () use ($rule, $engine) {
            $tagName = $rule->trigger_config['tag_name'] ?? null;
            $contacts = Contact::where('consent_status', 'opted_in')
                ->when($tagName, fn ($q) => $q->whereHas('tags', fn ($tq) => $tq->where('tags.name', $tagName)))
                ->get();

            foreach ($contacts as $contact) {
                $conversation = $contact->conversations()->first();
                if (! $conversation || $conversation->human_takeover) {
                    continue;
                }
                $alreadyRanToday = AutomationExecution::where('automation_rule_id', $rule->id)
                    ->where('contact_id', $contact->id)
                    ->whereDate('created_at', now()->toDateString())
                    ->exists();
                if ($alreadyRanToday) {
                    continue;
                }
                $engine->runRule($rule, $contact, $conversation);
            }
        });
    }
})->purpose('Run scheduled-time automation rules');

Schedule::command('campaigns:dispatch-due')->everyMinute();
Schedule::command('automations:run-scheduled')->everyMinute();

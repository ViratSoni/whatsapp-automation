<?php

namespace App\Services;

use App\Jobs\DeliverTenantWebhookJob;
use App\Models\Tenant;

class WebhookDispatcher
{
    public function dispatchForTenant(?int $tenantId, string $event, array $payload): void
    {
        if (! $tenantId) {
            return;
        }

        $tenant = Tenant::find($tenantId);
        if (! $tenant || $tenant->status !== 'active' || empty($tenant->webhook_url)) {
            return;
        }

        DeliverTenantWebhookJob::dispatch($tenant->id, $event, $payload);
    }
}

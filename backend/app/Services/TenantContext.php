<?php

namespace App\Services;

use App\Models\Tenant;

class TenantContext
{
    protected ?Tenant $tenant = null;

    public function set(?Tenant $tenant): void
    {
        $this->tenant = $tenant;
    }

    public function setById(?int $tenantId): void
    {
        if (! $tenantId) {
            $this->tenant = null;

            return;
        }

        if ($this->tenant && $this->tenant->id === $tenantId) {
            return;
        }

        $this->tenant = Tenant::find($tenantId);
    }

    public function get(): ?Tenant
    {
        return $this->tenant;
    }

    public function idOrNull(): ?int
    {
        return $this->tenant?->id;
    }

    public function id(): int
    {
        return $this->tenant?->id ?? 1;
    }

    public function accountKey(): string
    {
        return $this->tenant ? $this->tenant->accountKey() : 'default';
    }

    public function runWithTenant(int $tenantId, callable $callback): mixed
    {
        $previous = $this->tenant;
        $this->setById($tenantId);

        try {
            return $callback();
        } finally {
            $this->tenant = $previous;
        }
    }
}

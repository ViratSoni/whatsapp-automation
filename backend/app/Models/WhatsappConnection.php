<?php

namespace App\Models;

use App\Services\TenantContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WhatsappConnection extends Model
{
    protected $table = 'whatsapp_connection';

    protected $fillable = [
        'tenant_id',
        'account_key',
        'status',
        'phone_number',
        'display_name',
        'qr_code',
        'qr_updated_at',
        'last_connected_at',
        'last_disconnected_at',
        'last_error',
        'metadata',
    ];

    protected function casts(): array
    {
        return [
            'qr_updated_at' => 'datetime',
            'last_connected_at' => 'datetime',
            'last_disconnected_at' => 'datetime',
            'metadata' => 'array',
        ];
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    public static function current(?int $tenantId = null): self
    {
        $resolvedTenantId = $tenantId ?? app(TenantContext::class)->id();
        $tenant = Tenant::find($resolvedTenantId);
        $accountKey = $tenant ? $tenant->accountKey() : 'default';

        return self::firstOrCreate(
            ['tenant_id' => $resolvedTenantId],
            [
                'account_key' => $accountKey,
                'status' => 'disconnected',
            ]
        );
    }
}

<?php

namespace App\Models;

use App\Services\TenantContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Crypt;

class ApplicationSetting extends Model
{
    protected $fillable = [
        'tenant_id',
        'key',
        'group',
        'value',
        'is_encrypted',
    ];

    protected function casts(): array
    {
        return [
            'is_encrypted' => 'boolean',
        ];
    }

    public static function getValue(string $key, mixed $default = null, ?int $tenantId = null): mixed
    {
        $resolvedTenantId = $tenantId ?? app(TenantContext::class)->id();
        $row = self::where('tenant_id', $resolvedTenantId)->where('key', $key)->first();
        if (! $row || $row->value === null) {
            return $default;
        }

        $raw = $row->value;
        if ($row->is_encrypted) {
            try {
                $raw = Crypt::decryptString($raw);
            } catch (\Throwable) {
                return $default;
            }
        }

        $decoded = json_decode($raw, true);

        return json_last_error() === JSON_ERROR_NONE ? $decoded : $raw;
    }

    public static function setValue(string $key, mixed $value, string $group = 'general', bool $encrypt = false, ?int $tenantId = null): self
    {
        $resolvedTenantId = $tenantId ?? app(TenantContext::class)->id();
        $encoded = is_string($value) ? $value : json_encode($value);
        $stored = $encrypt && $encoded !== '' && $encoded !== null ? Crypt::encryptString((string) $encoded) : $encoded;

        return self::updateOrCreate(
            ['tenant_id' => $resolvedTenantId, 'key' => $key],
            [
                'group' => $group,
                'value' => $stored,
                'is_encrypted' => $encrypt,
            ]
        );
    }
}

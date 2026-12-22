<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Crypt;

class Tenant extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'name',
        'slug',
        'email',
        'whatsapp_number',
        'status',
        'workflows_enabled',
        'api_key_prefix',
        'api_key_hash',
        'api_key_encrypted',
        'webhook_url',
        'webhook_secret',
        'rate_limit_per_minute',
        'last_api_used_at',
        'notes',
    ];

    protected $hidden = [
        'api_key_hash',
        'api_key_encrypted',
        'webhook_secret',
    ];

    protected function casts(): array
    {
        return [
            'workflows_enabled' => 'boolean',
            'rate_limit_per_minute' => 'integer',
            'last_api_used_at' => 'datetime',
        ];
    }

    public function accountKey(): string
    {
        return $this->slug === 'default' ? 'default' : 'tenant_'.$this->id;
    }

    public function whatsappConnection(): HasOne
    {
        return $this->hasOne(WhatsappConnection::class);
    }

    public function webhookDeliveries(): HasMany
    {
        return $this->hasMany(WebhookDelivery::class);
    }

    public static function makeApiKeyPair(): array
    {
        $plain = 'wp_live_'.bin2hex(random_bytes(24));

        return [
            'plain' => $plain,
            'prefix' => substr($plain, 0, 16),
            'hash' => hash('sha256', $plain),
            'encrypted' => Crypt::encryptString($plain),
        ];
    }

    public function plainApiKey(): ?string
    {
        if (! $this->api_key_encrypted) {
            return null;
        }

        try {
            return Crypt::decryptString($this->api_key_encrypted);
        } catch (\Throwable) {
            return null;
        }
    }

    public static function makeWebhookSecretPair(): array
    {
        $plain = 'whsec_'.bin2hex(random_bytes(20));

        return [
            'plain' => $plain,
            'encrypted' => Crypt::encryptString($plain),
        ];
    }

    public function plainWebhookSecret(): ?string
    {
        if (! $this->webhook_secret) {
            return null;
        }

        try {
            return Crypt::decryptString($this->webhook_secret);
        } catch (\Throwable) {
            return null;
        }
    }
}

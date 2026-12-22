<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Contact extends Model
{
    use BelongsToTenant, SoftDeletes;

    protected $fillable = [
        'tenant_id',
        'name',
        'whatsapp_number',
        'email',
        'company',
        'notes',
        'source',
        'consent_status',
        'consent_source',
        'consent_timestamp',
        'opted_out_at',
    ];

    protected function casts(): array
    {
        return [
            'consent_timestamp' => 'datetime',
            'opted_out_at' => 'datetime',
        ];
    }

    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(Tag::class, 'contact_tag')->withTimestamps();
    }

    public function tagHistory(): HasMany
    {
        return $this->hasMany(ContactTag::class);
    }

    public function consents(): HasMany
    {
        return $this->hasMany(ContactConsent::class);
    }

    public function conversations(): HasMany
    {
        return $this->hasMany(Conversation::class);
    }

    public function messages(): HasMany
    {
        return $this->hasMany(Message::class);
    }

    public static function normalizeNumber(string $number): string
    {
        $beforeAt = explode('@', $number)[0];
        $beforeColon = explode(':', $beforeAt)[0];

        return preg_replace('/\D+/', '', $beforeColon) ?? '';
    }
}

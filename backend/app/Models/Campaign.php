<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Campaign extends Model
{
    use BelongsToTenant, SoftDeletes;

    protected $fillable = [
        'tenant_id',
        'name',
        'message_template_id',
        'message_body',
        'media_path',
        'media_type',
        'status',
        'filter_tags',
        'rate_limit_per_minute',
        'scheduled_at',
        'started_at',
        'completed_at',
        'total_recipients',
        'queued_count',
        'sent_count',
        'delivered_count',
        'read_count',
        'failed_count',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'filter_tags' => 'array',
            'rate_limit_per_minute' => 'integer',
            'scheduled_at' => 'datetime',
            'started_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    public function template(): BelongsTo
    {
        return $this->belongsTo(MessageTemplate::class, 'message_template_id');
    }

    public function recipients(): HasMany
    {
        return $this->hasMany(CampaignRecipient::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function refreshCounters(): void
    {
        $counts = $this->recipients()
            ->selectRaw('status, count(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $sent = (int) ($counts['sent'] ?? 0);
        $delivered = (int) ($counts['delivered'] ?? 0);
        $read = (int) ($counts['read'] ?? 0);
        $failed = (int) ($counts['failed'] ?? 0);
        $queued = (int) ($counts['queued'] ?? 0) + (int) ($counts['processing'] ?? 0);

        $this->update([
            'total_recipients' => $this->recipients()->count(),
            'queued_count' => $queued,
            'sent_count' => $sent + $delivered + $read,
            'delivered_count' => $delivered + $read,
            'read_count' => $read,
            'failed_count' => $failed,
        ]);
    }
}

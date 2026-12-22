<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WorkflowExecution extends Model
{
    use BelongsToTenant;

    protected $fillable = [
        'tenant_id',
        'workflow_id',
        'contact_id',
        'conversation_id',
        'status',
        'current_node_id',
        'steps_executed',
        'context_json',
        'error_message',
        'expires_at',
        'started_at',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'steps_executed' => 'integer',
            'context_json' => 'array',
            'expires_at' => 'datetime',
            'started_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    public function workflow(): BelongsTo
    {
        return $this->belongsTo(Workflow::class);
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }

    public function logs(): HasMany
    {
        return $this->hasMany(WorkflowExecutionLog::class)->orderBy('id');
    }
}

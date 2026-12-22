<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Str;

class Workflow extends Model
{
    use BelongsToTenant, SoftDeletes;

    protected $fillable = [
        'tenant_id',
        'uuid',
        'name',
        'description',
        'is_active',
        'trigger_type',
        'graph_json',
        'version',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'graph_json' => 'array',
            'version' => 'integer',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Workflow $workflow) {
            if (empty($workflow->uuid)) {
                $workflow->uuid = (string) Str::uuid();
            }
        });
    }

    public function executions(): HasMany
    {
        return $this->hasMany(WorkflowExecution::class);
    }

    public function findNode(string $nodeId): ?array
    {
        $nodes = $this->graph_json['nodes'] ?? [];
        foreach ($nodes as $node) {
            if (($node['id'] ?? null) === $nodeId) {
                return $node;
            }
        }

        return null;
    }

    public function findTriggerNode(): ?array
    {
        $nodes = $this->graph_json['nodes'] ?? [];
        foreach ($nodes as $node) {
            $type = (string) ($node['type'] ?? '');
            if (str_starts_with($type, 'trigger_')) {
                return $node;
            }
        }

        return $nodes[0] ?? null;
    }

    public function findOutgoingEdges(string $sourceNodeId, ?string $sourceHandle = null): array
    {
        $edges = $this->graph_json['edges'] ?? [];
        $matched = [];

        foreach ($edges as $edge) {
            if (($edge['source'] ?? null) !== $sourceNodeId) {
                continue;
            }

            if ($sourceHandle !== null) {
                $edgeHandle = $edge['sourceHandle'] ?? null;
                if ($edgeHandle !== $sourceHandle) {
                    continue;
                }
            }

            $matched[] = $edge;
        }

        return $matched;
    }
}

<?php

namespace App\Services\Workflow\Nodes;

use App\Models\WorkflowExecution;
use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\NodeResult;

class DelayNode implements WorkflowNodeInterface
{
    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult
    {
        $seconds = max(1, min(86400 * 7, (int) ($resolvedConfig['seconds'] ?? 5)));

        return new NodeResult(
            output: [
                'delayed_seconds' => $seconds,
                'resume_at' => now()->addSeconds($seconds)->toIso8601String(),
            ],
            waitType: 'delay',
            delaySeconds: $seconds,
        );
    }
}

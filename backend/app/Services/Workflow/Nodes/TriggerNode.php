<?php

namespace App\Services\Workflow\Nodes;

use App\Models\WorkflowExecution;
use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\NodeResult;

class TriggerNode implements WorkflowNodeInterface
{
    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult
    {
        return new NodeResult(
            output: [
                'triggered' => true,
                'trigger_type' => $node['type'] ?? 'trigger_message',
                'payload' => $execution->context_json['trigger'] ?? [],
            ]
        );
    }
}

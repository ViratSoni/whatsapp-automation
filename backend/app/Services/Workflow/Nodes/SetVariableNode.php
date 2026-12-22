<?php

namespace App\Services\Workflow\Nodes;

use App\Models\WorkflowExecution;
use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\NodeResult;

class SetVariableNode implements WorkflowNodeInterface
{
    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult
    {
        $key = trim((string) ($resolvedConfig['key'] ?? ''));
        $value = $resolvedConfig['value'] ?? '';

        $updates = $key !== '' ? [$key => $value] : [];

        return new NodeResult(
            output: $updates,
            variableUpdates: $updates,
        );
    }
}

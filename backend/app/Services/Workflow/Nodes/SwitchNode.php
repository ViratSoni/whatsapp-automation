<?php

namespace App\Services\Workflow\Nodes;

use App\Models\WorkflowExecution;
use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\NodeResult;

class SwitchNode implements WorkflowNodeInterface
{
    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult
    {
        $value = mb_strtolower(trim((string) ($resolvedConfig['value'] ?? '')));
        $cases = is_array($resolvedConfig['cases'] ?? null) ? $resolvedConfig['cases'] : [];

        $matchedHandle = 'default';
        foreach ($cases as $idx => $case) {
            $matchValue = mb_strtolower(trim((string) ($case['value'] ?? '')));
            if ($matchValue !== '' && $value === $matchValue) {
                $matchedHandle = (string) ($case['handle'] ?? 'case_'.$idx);
                break;
            }
        }

        return new NodeResult(
            output: [
                'value' => $value,
                'matched_handle' => $matchedHandle,
            ],
            nextHandle: $matchedHandle,
        );
    }
}

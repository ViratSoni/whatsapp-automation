<?php

namespace App\Services\Workflow\Nodes;

use App\Models\WorkflowExecution;
use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\NodeResult;

class IfConditionNode implements WorkflowNodeInterface
{
    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult
    {
        $left = $resolvedConfig['left'] ?? '';
        $op = (string) ($resolvedConfig['operator'] ?? $resolvedConfig['op'] ?? '==');
        $right = $resolvedConfig['right'] ?? '';

        $matched = $this->evaluate($left, $op, $right);

        return new NodeResult(
            output: [
                'left' => $left,
                'operator' => $op,
                'right' => $right,
                'matched' => $matched,
                'branch' => $matched ? 'true' : 'false',
            ],
            nextHandle: $matched ? 'true' : 'false',
        );
    }

    protected function evaluate(mixed $left, string $op, mixed $right): bool
    {
        $leftStr = is_scalar($left) ? trim((string) $left) : '';
        $rightStr = is_scalar($right) ? trim((string) $right) : '';

        return match ($op) {
            '==', 'equals' => mb_strtolower($leftStr) === mb_strtolower($rightStr),
            '!=', 'not_equals' => mb_strtolower($leftStr) !== mb_strtolower($rightStr),
            'contains' => $rightStr !== '' && str_contains(mb_strtolower($leftStr), mb_strtolower($rightStr)),
            'not_contains' => $rightStr === '' || ! str_contains(mb_strtolower($leftStr), mb_strtolower($rightStr)),
            'starts_with' => $rightStr !== '' && str_starts_with(mb_strtolower($leftStr), mb_strtolower($rightStr)),
            '>' => is_numeric($leftStr) && is_numeric($rightStr) && (float) $leftStr > (float) $rightStr,
            '>=' => is_numeric($leftStr) && is_numeric($rightStr) && (float) $leftStr >= (float) $rightStr,
            '<' => is_numeric($leftStr) && is_numeric($rightStr) && (float) $leftStr < (float) $rightStr,
            '<=' => is_numeric($leftStr) && is_numeric($rightStr) && (float) $leftStr <= (float) $rightStr,
            'exists', 'not_empty' => $leftStr !== '',
            'empty' => $leftStr === '',
            default => false,
        };
    }
}

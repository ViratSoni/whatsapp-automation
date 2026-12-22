<?php

namespace App\Services\Workflow\Nodes;

use App\Models\WorkflowExecution;
use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\NodeResult;

class WaitForReplyNode implements WorkflowNodeInterface
{
    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult
    {
        $timeoutSeconds = max(0, min(86400 * 7, (int) ($resolvedConfig['timeout_seconds'] ?? 3600)));

        return new NodeResult(
            output: [
                'waiting_for_reply' => true,
                'timeout_seconds' => $timeoutSeconds,
                'save_as' => (string) ($resolvedConfig['save_as'] ?? 'last_reply'),
            ],
            waitType: 'reply',
            delaySeconds: $timeoutSeconds > 0 ? $timeoutSeconds : null,
        );
    }
}

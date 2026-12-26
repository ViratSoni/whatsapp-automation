<?php

namespace App\Services\Workflow;

use App\Jobs\ExecuteWorkflowNodeJob;
use App\Models\WorkflowExecution;
use App\Models\WorkflowExecutionLog;
use RuntimeException;

class WorkflowRunner
{
    public const MAX_STEPS = 50;

    public function __construct(
        protected NodeRegistry $registry,
        protected ExpressionResolver $resolver
    ) {}

    public function runNode(
        WorkflowExecution $execution,
        string $nodeId,
        bool $isTimeoutCheck = false,
        ?string $resumeFromHandle = null
    ): void {
        $execution->refresh();

        if (in_array($execution->status, ['completed', 'failed', 'cancelled'], true)) {
            return;
        }

        // If this is a scheduled timeout check for a wait_reply node:
        if ($isTimeoutCheck) {
            if ($execution->status !== 'waiting_reply' || $execution->current_node_id !== $nodeId) {
                return; // Already resumed by user reply
            }

            $workflow = $execution->workflow;
            if (! $workflow) {
                $this->fail($execution, 'Workflow no longer exists.');

                return;
            }

            $execution->update(['status' => 'running', 'expires_at' => null]);
            $this->dispatchNextEdges($execution, $nodeId, 'timeout');

            return;
        }

        // If resuming after a delay or user reply along a specific handle:
        if ($resumeFromHandle !== null) {
            $execution->update(['status' => 'running', 'expires_at' => null]);
            $this->dispatchNextEdges($execution, $nodeId, $resumeFromHandle === '' ? null : $resumeFromHandle);

            return;
        }

        if ($execution->steps_executed >= self::MAX_STEPS) {
            $this->fail($execution, 'Maximum workflow step limit ('.self::MAX_STEPS.') exceeded. Possible infinite loop.');

            return;
        }

        $workflow = $execution->workflow;
        if (! $workflow) {
            $this->fail($execution, 'Workflow not found.');

            return;
        }

        $node = $workflow->findNode($nodeId);
        if (! $node) {
            $this->fail($execution, "Node '{$nodeId}' not found in workflow graph.");

            return;
        }

        $nodeType = (string) ($node['type'] ?? '');
        $rawConfig = is_array($node['data'] ?? null) ? $node['data'] : [];
        $context = is_array($execution->context_json) ? $execution->context_json : [];
        $resolvedConfig = $rawConfig;

        $startedAt = microtime(true);

        try {
            $resolvedConfig = $this->resolver->resolve($rawConfig, $context);
            $handler = $this->registry->make($nodeType);
            $result = $handler->execute($node, $execution, $resolvedConfig);

            $durationMs = (int) round((microtime(true) - $startedAt) * 1000);

            $context['nodes'][$nodeId] = $result->output;
            if (! empty($result->variableUpdates)) {
                $context['variables'] = array_merge($context['variables'] ?? [], $result->variableUpdates);
            }

            $execution->update([
                'current_node_id' => $nodeId,
                'steps_executed' => $execution->steps_executed + 1,
                'context_json' => $context,
            ]);

            WorkflowExecutionLog::create([
                'tenant_id' => $execution->tenant_id,
                'workflow_execution_id' => $execution->id,
                'node_id' => $nodeId,
                'node_type' => $nodeType,
                'status' => 'success',
                'input_json' => $resolvedConfig,
                'output_json' => $result->output,
                'duration_ms' => $durationMs,
            ]);

            if ($result->stopExecution) {
                $this->complete($execution);

                return;
            }

            if ($result->waitType === 'delay' && $result->delaySeconds) {
                $execution->update([
                    'status' => 'waiting_delay',
                    'expires_at' => now()->addSeconds($result->delaySeconds),
                ]);

                ExecuteWorkflowNodeJob::dispatch(
                    $execution->tenant_id,
                    $execution->id,
                    $nodeId,
                    false,
                    ''
                )->delay(now()->addSeconds($result->delaySeconds));

                return;
            }

            if ($result->waitType === 'reply') {
                $execution->update([
                    'status' => 'waiting_reply',
                    'expires_at' => $result->delaySeconds ? now()->addSeconds($result->delaySeconds) : null,
                ]);

                if ($result->delaySeconds) {
                    ExecuteWorkflowNodeJob::dispatch(
                        $execution->tenant_id,
                        $execution->id,
                        $nodeId,
                        true,
                        null
                    )->delay(now()->addSeconds($result->delaySeconds));
                }

                return;
            }

            $this->dispatchNextEdges($execution, $nodeId, $result->nextHandle);
        } catch (\Throwable $e) {
            $durationMs = (int) round((microtime(true) - $startedAt) * 1000);

            WorkflowExecutionLog::create([
                'tenant_id' => $execution->tenant_id,
                'workflow_execution_id' => $execution->id,
                'node_id' => $nodeId,
                'node_type' => $nodeType,
                'status' => 'failed',
                'input_json' => $resolvedConfig,
                'error_message' => $e->getMessage(),
                'duration_ms' => $durationMs,
            ]);

            $this->fail($execution, $e->getMessage());
        }
    }

    protected function dispatchNextEdges(WorkflowExecution $execution, string $sourceNodeId, ?string $sourceHandle = null): void
    {
        $workflow = $execution->workflow;
        if (! $workflow) {
            $this->complete($execution);

            return;
        }

        $edges = $workflow->findOutgoingEdges($sourceNodeId, $sourceHandle);
        if (empty($edges)) {
            $this->complete($execution);

            return;
        }

        foreach ($edges as $edge) {
            $targetId = (string) ($edge['target'] ?? '');
            if ($targetId === '') {
                continue;
            }

            ExecuteWorkflowNodeJob::dispatchSync(
                $execution->tenant_id,
                $execution->id,
                $targetId
            );
        }
    }

    protected function complete(WorkflowExecution $execution): void
    {
        $execution->update([
            'status' => 'completed',
            'completed_at' => now(),
            'expires_at' => null,
        ]);
    }

    protected function fail(WorkflowExecution $execution, string $message): void
    {
        $execution->update([
            'status' => 'failed',
            'error_message' => $message,
            'completed_at' => now(),
            'expires_at' => null,
        ]);
    }
}

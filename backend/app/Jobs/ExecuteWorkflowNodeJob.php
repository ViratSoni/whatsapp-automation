<?php

namespace App\Jobs;

use App\Models\WorkflowExecution;
use App\Services\TenantContext;
use App\Services\Workflow\WorkflowRunner;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class ExecuteWorkflowNodeJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public int $backoff = 5;

    public function __construct(
        public int $tenantId,
        public int $executionId,
        public string $nodeId,
        public bool $isTimeoutCheck = false,
        public ?string $resumeFromHandle = null,
    ) {}

    public function handle(TenantContext $tenantContext, WorkflowRunner $runner): void
    {
        $tenantContext->runWithTenant($this->tenantId, function () use ($runner) {
            $execution = WorkflowExecution::find($this->executionId);
            if (! $execution) {
                return;
            }

            $runner->runNode(
                $execution,
                $this->nodeId,
                $this->isTimeoutCheck,
                $this->resumeFromHandle
            );
        });
    }

    public function failed(\Throwable $exception): void
    {
        $execution = WorkflowExecution::withoutGlobalScopes()->find($this->executionId);
        if (! $execution || in_array($execution->status, ['completed', 'failed', 'cancelled'], true)) {
            return;
        }

        $execution->update([
            'status' => 'failed',
            'error_message' => $exception->getMessage(),
            'completed_at' => now(),
            'expires_at' => null,
        ]);
    }
}

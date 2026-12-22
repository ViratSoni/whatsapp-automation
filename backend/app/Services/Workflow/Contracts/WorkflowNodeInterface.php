<?php

namespace App\Services\Workflow\Contracts;

use App\Models\WorkflowExecution;
use App\Services\Workflow\NodeResult;

interface WorkflowNodeInterface
{
    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult;
}

<?php

namespace App\Services\Workflow;

class NodeResult
{
    public function __construct(
        public array $output = [],
        public ?string $nextHandle = null,
        public ?string $waitType = null,
        public ?int $delaySeconds = null,
        public array $variableUpdates = [],
        public bool $stopExecution = false,
    ) {}
}

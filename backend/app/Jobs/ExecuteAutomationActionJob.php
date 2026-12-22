<?php

namespace App\Jobs;

use App\Models\AutomationExecution;
use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use App\Services\AutomationEngine;
use App\Services\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class ExecuteAutomationActionJob implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public int $executionId,
        public int $contactId,
        public int $conversationId,
        public ?int $messageId,
        public array $remainingActions
    ) {}

    public function handle(AutomationEngine $engine, TenantContext $tenantContext): void
    {
        $execution = AutomationExecution::withoutGlobalScope('tenant')->with([
            'rule' => fn ($q) => $q->withoutGlobalScope('tenant'),
        ])->find($this->executionId);

        if (! $execution) {
            return;
        }

        $tenantId = (int) ($execution->tenant_id ?? 1);

        $tenantContext->runWithTenant($tenantId, function () use ($execution, $engine) {
            $contact = Contact::find($this->contactId);
            $conversation = Conversation::find($this->conversationId);
            $message = $this->messageId ? Message::find($this->messageId) : null;

            if (! $contact || ! $conversation || $conversation->human_takeover) {
                return;
            }

            $engine->executeActionsList($execution, $contact, $conversation, $message, $this->remainingActions);
        });
    }
}

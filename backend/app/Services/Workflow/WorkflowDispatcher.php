<?php

namespace App\Services\Workflow;

use App\Jobs\ExecuteWorkflowNodeJob;
use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\Workflow;
use App\Models\WorkflowExecution;
use App\Services\TenantContext;

class WorkflowDispatcher
{
    public function __construct(
        protected TenantContext $tenantContext
    ) {}

    /**
     * Handle an incoming WhatsApp message for the active tenant.
     * Returns true if a workflow resumed or started for this message.
     */
    public function handleIncomingMessage(
        Message $message,
        Contact $contact,
        Conversation $conversation
    ): bool {
        $tenant = $this->tenantContext->get();
        if (! $tenant || ! $tenant->workflows_enabled) {
            return false;
        }

        // 1. Check if this contact has a paused 'waiting_reply' execution
        $waiting = WorkflowExecution::where('contact_id', $contact->id)
            ->where('status', 'waiting_reply')
            ->orderByDesc('id')
            ->first();

        if ($waiting && $waiting->current_node_id) {
            $workflow = $waiting->workflow;
            $waitNode = $workflow?->findNode($waiting->current_node_id);
            $saveAs = (string) ($waitNode['data']['save_as'] ?? 'last_reply');

            $context = is_array($waiting->context_json) ? $waiting->context_json : [];
            $context['variables'][$saveAs] = (string) $message->content;
            $context['nodes'][$waiting->current_node_id]['reply'] = (string) $message->content;
            $context['nodes'][$waiting->current_node_id]['reply_message_id'] = $message->id;

            $waiting->update([
                'status' => 'running',
                'context_json' => $context,
                'expires_at' => null,
            ]);

            ExecuteWorkflowNodeJob::dispatchSync(
                $waiting->tenant_id,
                $waiting->id,
                $waiting->current_node_id,
                false,
                'reply'
            );

            return true;
        }

        // 2. Match active message_received workflows
        $workflows = Workflow::where('is_active', true)
            ->where('trigger_type', 'message_received')
            ->orderBy('id')
            ->get();

        $startedAny = false;
        foreach ($workflows as $workflow) {
            $triggerNode = $workflow->findTriggerNode();
            if (! $triggerNode) {
                continue;
            }

            if (! $this->matchesMessageTrigger($triggerNode, (string) $message->content)) {
                continue;
            }

            $this->startExecution($workflow, [
                'trigger' => [
                    'type' => 'message_received',
                    'text' => (string) $message->content,
                    'message_id' => $message->id,
                ],
                'contact' => [
                    'id' => $contact->id,
                    'name' => $contact->name ?: $contact->whatsapp_number,
                    'phone' => $contact->whatsapp_number,
                    'company' => $contact->company ?? '',
                ],
                'variables' => [],
                'nodes' => [],
            ], $contact, $conversation);

            $startedAny = true;
        }

        return $startedAny;
    }

    public function triggerWebhook(Workflow $workflow, array $payload, ?Contact $contact = null, ?Conversation $conversation = null): WorkflowExecution
    {
        return $this->startExecution($workflow, [
            'trigger' => [
                'type' => 'webhook',
                'payload' => $payload,
            ],
            'contact' => $contact ? [
                'id' => $contact->id,
                'name' => $contact->name ?: $contact->whatsapp_number,
                'phone' => $contact->whatsapp_number,
                'company' => $contact->company ?? '',
            ] : [],
            'variables' => [],
            'nodes' => [],
        ], $contact, $conversation);
    }

    public function startExecution(
        Workflow $workflow,
        array $context,
        ?Contact $contact = null,
        ?Conversation $conversation = null
    ): WorkflowExecution {
        $triggerNode = $workflow->findTriggerNode();
        $startNodeId = $triggerNode['id'] ?? '';

        $execution = WorkflowExecution::create([
            'tenant_id' => $workflow->tenant_id,
            'workflow_id' => $workflow->id,
            'contact_id' => $contact?->id,
            'conversation_id' => $conversation?->id,
            'status' => 'running',
            'current_node_id' => $startNodeId,
            'steps_executed' => 0,
            'context_json' => $context,
            'started_at' => now(),
        ]);

        if ($startNodeId !== '') {
            ExecuteWorkflowNodeJob::dispatchSync(
                $execution->tenant_id,
                $execution->id,
                $startNodeId
            );
        }

        return $execution;
    }

    protected function matchesMessageTrigger(array $triggerNode, string $messageText): bool
    {
        $data = is_array($triggerNode['data'] ?? null) ? $triggerNode['data'] : [];
        $matchType = (string) ($data['match'] ?? 'any');
        $keyword = trim((string) ($data['keyword'] ?? ''));

        if ($matchType === 'any' || $keyword === '') {
            return true;
        }

        $haystack = mb_strtolower(trim($messageText));
        $needle = mb_strtolower($keyword);

        return match ($matchType) {
            'exact' => $haystack === $needle,
            'starts_with' => str_starts_with($haystack, $needle),
            'contains' => str_contains($haystack, $needle),
            default => true,
        };
    }
}

<?php

namespace App\Services\Workflow\Nodes;

use App\Models\MessageTemplate;
use App\Models\WorkflowExecution;
use App\Services\MessageService;
use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\NodeResult;
use Illuminate\Support\Facades\RateLimiter;
use RuntimeException;

class WhatsAppSendNode implements WorkflowNodeInterface
{
    public function __construct(
        protected MessageService $messageService
    ) {}

    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult
    {
        $isSimulated = (bool) ($execution->context_json['trigger']['simulated'] ?? false);

        $type = (string) ($node['type'] ?? 'wa_send_text');
        $text = '';

        if ($type === 'wa_send_template') {
            $templateId = (int) ($resolvedConfig['template_id'] ?? 0);
            $template = MessageTemplate::find($templateId);
            if (! $template) {
                throw new RuntimeException("Template #{$templateId} not found.");
            }
            $contact = $execution->contact;
            $vars = array_merge([
                'name' => $contact?->name ?: ($contact?->whatsapp_number ?? ''),
                'phone' => $contact?->whatsapp_number ?? '',
                'company' => $contact?->company ?? '',
            ], $execution->context_json['variables'] ?? []);
            $text = $template->renderBody($vars);
        } else {
            $text = trim((string) ($resolvedConfig['text'] ?? ''));
        }

        if ($text === '') {
            return new NodeResult(output: ['skipped' => true, 'reason' => 'Empty message text']);
        }

        // Test runs (Test button) never send real WhatsApp messages
        if ($isSimulated) {
            return new NodeResult(output: [
                'simulated' => true,
                'content' => $text,
                'note' => 'Test run: message was not sent to WhatsApp.',
            ]);
        }

        $conversation = $execution->conversation;
        if (! $conversation) {
            throw new RuntimeException('Cannot send WhatsApp message: execution has no associated conversation.');
        }

        // Per-tenant anti-ban throttle (max 30 workflow messages per minute per tenant)
        $rateKey = "workflow:wa_send:tenant:{$execution->tenant_id}";
        if (RateLimiter::tooManyAttempts($rateKey, 30)) {
            throw new RuntimeException('Tenant WhatsApp workflow send rate limit exceeded (30/min).');
        }
        RateLimiter::hit($rateKey, 60);

        $metadata = [
            'origin' => 'workflow',
            'workflow_id' => $execution->workflow_id,
            'workflow_execution_id' => $execution->id,
            'node_id' => $node['id'] ?? null,
        ];
        if ($type === 'wa_send_template') {
            $metadata['template_id'] = (int) ($resolvedConfig['template_id'] ?? 0);
        }

        $sent = $this->messageService->sendText($conversation, $text, $metadata);

        if ($sent->status === 'failed') {
            throw new RuntimeException($sent->error_message ?: 'WhatsApp message delivery failed.');
        }

        return new NodeResult(
            output: [
                'message_id' => $sent->id,
                'status' => $sent->status,
                'content' => $text,
            ]
        );
    }
}


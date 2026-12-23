<?php

namespace App\Services\Workflow\Nodes;

use App\Models\WorkflowExecution;
use App\Services\AiAssistantService;
use App\Services\MessageService;
use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\NodeResult;
use RuntimeException;

class AiReplyNode implements WorkflowNodeInterface
{
    public function __construct(
        protected AiAssistantService $aiAssistant,
        protected MessageService $messageService
    ) {}

    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult
    {
        $prompt = trim((string) ($resolvedConfig['prompt'] ?? ($execution->context_json['trigger']['text'] ?? '')));
        $sendReply = (bool) ($resolvedConfig['send_reply'] ?? true);

        $result = $this->aiAssistant->generateReply(
            $prompt !== '' ? $prompt : 'Customer sent a message.',
            $execution->contact,
            $execution->conversation
        );

        $reply = (string) ($result['reply'] ?? '');
        $sentMessageId = null;

        $isSimulated = (bool) ($execution->context_json['trigger']['simulated'] ?? false);
        if ($sendReply && ! $isSimulated && $reply !== '' && $execution->conversation) {
            $sent = $this->messageService->sendText($execution->conversation, $reply, [
                'origin' => 'workflow_ai',
                'workflow_id' => $execution->workflow_id,
                'workflow_execution_id' => $execution->id,
            ]);
            if ($sent->status === 'failed') {
                throw new RuntimeException($sent->error_message ?: 'WhatsApp AI reply delivery failed.');
            }
            $sentMessageId = $sent->id;
        }

        return new NodeResult(
            output: array_filter([
                'reply' => $reply,
                'status' => $result['status'] ?? 'ok',
                'sent_message_id' => $sentMessageId,
                'error' => $result['log']?->error_message,
            ], static fn ($value) => $value !== null)
        );
    }
}

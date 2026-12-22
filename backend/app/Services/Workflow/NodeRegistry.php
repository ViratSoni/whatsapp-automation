<?php

namespace App\Services\Workflow;

use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\Nodes\AiReplyNode;
use App\Services\Workflow\Nodes\ContactActionNode;
use App\Services\Workflow\Nodes\DelayNode;
use App\Services\Workflow\Nodes\HttpRequestNode;
use App\Services\Workflow\Nodes\IfConditionNode;
use App\Services\Workflow\Nodes\SetVariableNode;
use App\Services\Workflow\Nodes\SwitchNode;
use App\Services\Workflow\Nodes\TriggerNode;
use App\Services\Workflow\Nodes\WaitForReplyNode;
use App\Services\Workflow\Nodes\WhatsAppSendNode;
use InvalidArgumentException;

class NodeRegistry
{
    protected array $map = [
        'trigger_message' => TriggerNode::class,
        'trigger_webhook' => TriggerNode::class,
        'trigger_schedule' => TriggerNode::class,
        'trigger_tag' => TriggerNode::class,
        'if_condition' => IfConditionNode::class,
        'switch' => SwitchNode::class,
        'delay' => DelayNode::class,
        'wait_reply' => WaitForReplyNode::class,
        'set_variable' => SetVariableNode::class,
        'wa_send_text' => WhatsAppSendNode::class,
        'wa_send_template' => WhatsAppSendNode::class,
        'http_request' => HttpRequestNode::class,
        'ai_reply' => AiReplyNode::class,
        'contact_action' => ContactActionNode::class,
    ];

    public function make(string $type): WorkflowNodeInterface
    {
        if (! isset($this->map[$type])) {
            throw new InvalidArgumentException("Unsupported workflow node type: {$type}");
        }

        return app($this->map[$type]);
    }

    public function supportedTypes(): array
    {
        return array_keys($this->map);
    }
}

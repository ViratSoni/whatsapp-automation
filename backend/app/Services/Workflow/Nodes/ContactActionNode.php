<?php

namespace App\Services\Workflow\Nodes;

use App\Models\ContactTag;
use App\Models\Tag;
use App\Models\WorkflowExecution;
use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\NodeResult;

class ContactActionNode implements WorkflowNodeInterface
{
    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult
    {
        $action = (string) ($resolvedConfig['action'] ?? 'add_tag');
        $contact = $execution->contact;
        $conversation = $execution->conversation;

        if ($action === 'human_takeover' && $conversation) {
            $conversation->update(['human_takeover' => true]);

            return new NodeResult(output: ['action' => 'human_takeover', 'conversation_id' => $conversation->id]);
        }

        if ($action === 'add_tag' && $contact) {
            $tagName = trim((string) ($resolvedConfig['tag_name'] ?? ''));
            if ($tagName !== '') {
                $tag = Tag::firstOrCreate(['name' => $tagName]);
                $contact->tags()->syncWithoutDetaching([$tag->id]);
                ContactTag::firstOrCreate([
                    'contact_id' => $contact->id,
                    'tag_id' => $tag->id,
                ], ['source' => 'workflow']);

                return new NodeResult(output: ['action' => 'add_tag', 'tag' => $tag->name]);
            }
        }

        if ($action === 'remove_tag' && $contact) {
            $tagName = trim((string) ($resolvedConfig['tag_name'] ?? ''));
            if ($tagName !== '') {
                $tag = Tag::where('name', $tagName)->first();
                if ($tag) {
                    $contact->tags()->detach($tag->id);
                }

                return new NodeResult(output: ['action' => 'remove_tag', 'tag' => $tagName]);
            }
        }

        return new NodeResult(output: ['action' => $action, 'skipped' => true]);
    }
}

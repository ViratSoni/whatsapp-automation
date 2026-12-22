<?php

namespace App\Services;

use App\Jobs\ExecuteAutomationActionJob;
use App\Models\ApplicationSetting;
use App\Models\AuditLog;
use App\Models\AutomationExecution;
use App\Models\AutomationLog;
use App\Models\AutomationRule;
use App\Models\Contact;
use App\Models\ContactTag;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\MessageTemplate;
use App\Models\Tag;
use App\Services\Workflow\WorkflowDispatcher;
use Carbon\Carbon;

class AutomationEngine
{
    public function __construct(
        protected MessageService $messageService,
        protected AiAssistantService $aiAssistant,
        protected WorkflowDispatcher $workflowDispatcher
    ) {}

    public function handleIncomingMessage(
        Message $message,
        Contact $contact,
        Conversation $conversation,
        bool $isNewContact = false,
        bool $isFirstConversation = false
    ): void {
        if (! (bool) ApplicationSetting::getValue('automation_enabled', true)) {
            return;
        }

        if ($conversation->human_takeover) {
            return;
        }

        // Visual DAG Workflow Engine (per-tenant opt-in via tenants.workflows_enabled)
        if ($this->workflowDispatcher->handleIncomingMessage($message, $contact, $conversation)) {
            return;
        }

        $rules = AutomationRule::where('is_active', true)
            ->orderBy('priority')
            ->orderBy('id')
            ->get();

        $matchedAnyRule = false;

        foreach ($rules as $rule) {
            if (! $this->matchesTrigger($rule, $message, $contact, $conversation, $isNewContact, $isFirstConversation)) {
                continue;
            }

            if (! $this->matchesConditions($rule, $message, $contact, $conversation)) {
                continue;
            }

            // Prevent duplicate execution for same message or active cooldown
            if ($this->isDuplicateOrInCooldown($rule, $message, $conversation)) {
                continue;
            }

            $matchedAnyRule = true;
            $this->runRule($rule, $contact, $conversation, $message);

            if ($rule->stop_on_match) {
                break;
            }
        }

        // If no rule matched: use AI auto-reply if enabled, otherwise Busy/Away auto-reply if enabled
        if (! $matchedAnyRule && $this->aiAssistant->isEnabled() && trim((string) $message->content) !== '') {
            $result = $this->aiAssistant->generateReply((string) $message->content, $contact, $conversation, $message);
            if (! empty($result['reply'])) {
                $this->messageService->sendText($conversation, $result['reply'], ['origin' => 'ai_auto_reply']);
            }
        } elseif (! $matchedAnyRule && (bool) ApplicationSetting::getValue('away_mode_enabled', false)) {
            $this->sendAwayReplyIfDue($contact, $conversation);
        }
    }

    protected function sendAwayReplyIfDue(Contact $contact, Conversation $conversation): void
    {
        $cooldownMinutes = max(0, (int) ApplicationSetting::getValue('away_cooldown_minutes', 30));
        if ($cooldownMinutes > 0) {
            $recentAway = Message::where('conversation_id', $conversation->id)
                ->where('direction', 'outgoing')
                ->where('created_at', '>=', now()->subMinutes($cooldownMinutes))
                ->get()
                ->contains(fn (Message $m) => ($m->metadata['origin'] ?? null) === 'away_auto_reply');

            if ($recentAway) {
                return;
            }
        }

        $template = (string) ApplicationSetting::getValue(
            'away_message',
            "Thank you for reaching out, {{name}}. I'm currently busy and will get back to you shortly."
        );

        $reply = $this->interpolate($template, [
            'name' => $contact->name ?: $contact->whatsapp_number,
            'phone' => $contact->whatsapp_number,
            'company' => $contact->company ?? '',
        ]);

        if (trim($reply) !== '') {
            $this->messageService->sendText($conversation, $reply, ['origin' => 'away_auto_reply']);
        }
    }

    public function runRule(AutomationRule $rule, Contact $contact, Conversation $conversation, ?Message $message = null): AutomationExecution
    {
        $execution = AutomationExecution::create([
            'automation_rule_id' => $rule->id,
            'contact_id' => $contact->id,
            'conversation_id' => $conversation->id,
            'message_id' => $message?->id,
            'status' => 'running',
            'trigger_payload' => [
                'trigger_type' => $rule->trigger_type,
                'message_content' => $message?->content,
            ],
            'started_at' => now(),
        ]);

        $this->log($execution, 'info', "Started automation rule '{$rule->name}'.");

        $this->executeActionsList($execution, $contact, $conversation, $message, $rule->actions ?? []);

        return $execution->fresh();
    }

    public function executeActionsList(
        AutomationExecution $execution,
        Contact $contact,
        Conversation $conversation,
        ?Message $message,
        array $actions
    ): void {
        try {
            $total = count($actions);
            for ($i = 0; $i < $total; $i++) {
                $action = $actions[$i];
                $type = $action['type'] ?? '';

                if ($type === 'wait_duration') {
                    $seconds = max(1, min(86400, (int) ($action['seconds'] ?? 5)));
                    $remaining = array_slice($actions, $i + 1);
                    if (! empty($remaining)) {
                        ExecuteAutomationActionJob::dispatch(
                            $execution->id,
                            $contact->id,
                            $conversation->id,
                            $message?->id,
                            $remaining
                        )->delay(now()->addSeconds($seconds));
                        $this->log($execution, 'info', "Scheduled remaining actions after {$seconds}s delay.");
                        $execution->update(['status' => 'waiting']);

                        return;
                    }
                    continue;
                }

                $this->executeSingleAction($execution, $action, $contact, $conversation, $message);
            }

            $execution->update([
                'status' => 'completed',
                'completed_at' => now(),
            ]);
            $this->log($execution, 'info', 'Automation execution completed.');
        } catch (\Throwable $e) {
            $execution->update([
                'status' => 'failed',
                'completed_at' => now(),
                'error_message' => $e->getMessage(),
            ]);
            $this->log($execution, 'error', 'Automation failed: '.$e->getMessage());
        }
    }

    protected function executeSingleAction(
        AutomationExecution $execution,
        array $action,
        Contact $contact,
        Conversation $conversation,
        ?Message $message
    ): void {
        $type = $action['type'] ?? '';
        $vars = [
            'name' => $contact->name ?: $contact->whatsapp_number,
            'phone' => $contact->whatsapp_number,
            'company' => $contact->company ?? '',
        ];

        switch ($type) {
            case 'send_text':
                $text = $this->interpolate((string) ($action['text'] ?? ''), $vars);
                if ($text !== '') {
                    $sent = $this->messageService->sendText($conversation, $text, ['origin' => 'automation', 'rule_id' => $execution->automation_rule_id]);
                    $this->log($execution, $sent->status === 'failed' ? 'error' : 'info', "Sent text action (status: {$sent->status}).");
                }
                break;

            case 'send_template':
                $templateId = (int) ($action['template_id'] ?? 0);
                $template = MessageTemplate::find($templateId);
                if ($template) {
                    $text = $template->renderBody($vars);
                    $sent = $this->messageService->sendText($conversation, $text, [
                        'origin' => 'automation_template',
                        'template_id' => $template->id,
                        'rule_id' => $execution->automation_rule_id,
                    ]);
                    $this->log($execution, 'info', "Sent template '{$template->name}' (status: {$sent->status}).");
                }
                break;

            case 'add_tag':
                $tagName = trim((string) ($action['tag_name'] ?? ''));
                $tagId = $action['tag_id'] ?? null;
                $tag = $tagId ? Tag::find($tagId) : ($tagName !== '' ? Tag::firstOrCreate(['name' => $tagName]) : null);
                if ($tag) {
                    $contact->tags()->syncWithoutDetaching([$tag->id]);
                    ContactTag::create([
                        'contact_id' => $contact->id,
                        'tag_id' => $tag->id,
                        'source' => 'automation',
                    ]);
                    $this->log($execution, 'info', "Added tag '{$tag->name}'.");
                }
                break;

            case 'remove_tag':
                $tagName = trim((string) ($action['tag_name'] ?? ''));
                $tagId = $action['tag_id'] ?? null;
                $tag = $tagId ? Tag::find($tagId) : ($tagName !== '' ? Tag::where('name', $tagName)->first() : null);
                if ($tag) {
                    $contact->tags()->detach($tag->id);
                    $this->log($execution, 'info', "Removed tag '{$tag->name}'.");
                }
                break;

            case 'assign_conversation':
                $userId = $action['user_id'] ?? null;
                if ($userId) {
                    $conversation->update(['assigned_user_id' => (int) $userId]);
                    $this->log($execution, 'info', "Assigned conversation to user #{$userId}.");
                }
                break;

            case 'notify_admin':
                $note = (string) ($action['message'] ?? "Automation notification for {$contact->whatsapp_number}");
                AuditLog::record('automation.admin_notification', Conversation::class, $conversation->id, [
                    'rule_id' => $execution->automation_rule_id,
                    'note' => $note,
                ]);
                $this->log($execution, 'info', "Admin notified: {$note}");
                break;

            case 'trigger_ai':
                $prompt = $message?->content ?: (string) ($action['prompt'] ?? 'Customer sent a message.');
                $aiResult = $this->aiAssistant->generateReply($prompt, $contact, $conversation, $message);
                if (! empty($aiResult['reply'])) {
                    $this->messageService->sendText($conversation, $aiResult['reply'], ['origin' => 'automation_ai', 'rule_id' => $execution->automation_rule_id]);
                }
                $this->log($execution, 'info', "Triggered AI assistant (status: {$aiResult['status']}).");
                break;
        }
    }

    protected function matchesTrigger(
        AutomationRule $rule,
        Message $message,
        Contact $contact,
        Conversation $conversation,
        bool $isNewContact,
        bool $isFirstConversation
    ): bool {
        $config = $rule->trigger_config ?? [];

        return match ($rule->trigger_type) {
            'incoming_message' => true,
            'first_message' => $isFirstConversation || $conversation->messages()->where('direction', 'incoming')->count() <= 1,
            'new_contact' => $isNewContact,
            'keyword_detected' => $this->containsAnyKeyword((string) $message->content, $config['keywords'] ?? ($config['keyword'] ?? '')),
            'contact_tag' => $contact->tags()->where('tags.name', $config['tag_name'] ?? '')->orWhere('tags.id', $config['tag_id'] ?? 0)->exists(),
            default => false,
        };
    }

    protected function matchesConditions(AutomationRule $rule, Message $message, Contact $contact, Conversation $conversation): bool
    {
        $conditions = $rule->conditions ?? [];
        if (empty($conditions)) {
            return true;
        }

        foreach ($conditions as $condition) {
            $type = $condition['type'] ?? '';
            $value = $condition['value'] ?? null;

            $passed = match ($type) {
                'keyword_contains' => $this->containsAnyKeyword((string) $message->content, $value ?? ''),
                'has_tag' => $contact->tags()->where('tags.name', (string) $value)->orWhere('tags.id', (int) $value)->exists(),
                'within_time_window' => $this->withinTimeWindow($condition['start'] ?? '09:00', $condition['end'] ?? '18:00'),
                'outside_time_window' => ! $this->withinTimeWindow($condition['start'] ?? '09:00', $condition['end'] ?? '18:00'),
                'when_away_mode' => (bool) ApplicationSetting::getValue('away_mode_enabled', false),
                'has_active_conversation' => $conversation->status === 'open',
                'automation_enabled' => (bool) ApplicationSetting::getValue('automation_enabled', true),
                default => true,
            };

            if (! $passed) {
                return false;
            }
        }

        return true;
    }

    protected function isDuplicateOrInCooldown(AutomationRule $rule, Message $message, Conversation $conversation): bool
    {
        if (AutomationExecution::where('automation_rule_id', $rule->id)->where('message_id', $message->id)->exists()) {
            return true;
        }

        if ($rule->cooldown_seconds > 0) {
            $cutoff = now()->subSeconds($rule->cooldown_seconds);

            return AutomationExecution::where('automation_rule_id', $rule->id)
                ->where('conversation_id', $conversation->id)
                ->where('created_at', '>=', $cutoff)
                ->exists();
        }

        return false;
    }

    protected function containsAnyKeyword(string $content, mixed $keywords): bool
    {
        $haystack = mb_strtolower($content);
        if ($haystack === '') {
            return false;
        }

        $list = is_array($keywords)
            ? $keywords
            : array_filter(array_map('trim', explode(',', (string) $keywords)));

        foreach ($list as $kw) {
            $needle = mb_strtolower(trim((string) $kw));
            if ($needle !== '' && str_contains($haystack, $needle)) {
                return true;
            }
        }

        return false;
    }

    protected function withinTimeWindow(string $start, string $end): bool
    {
        $now = Carbon::now()->format('H:i');
        if ($start <= $end) {
            return $now >= $start && $now <= $end;
        }

        return $now >= $start || $now <= $end;
    }

    protected function interpolate(string $text, array $vars): string
    {
        foreach ($vars as $key => $val) {
            $text = str_replace('{{'.$key.'}}', (string) $val, $text);
        }

        return $text;
    }

    protected function log(AutomationExecution $execution, string $level, string $message, array $context = []): void
    {
        AutomationLog::create([
            'automation_execution_id' => $execution->id,
            'automation_rule_id' => $execution->automation_rule_id,
            'level' => $level,
            'message' => $message,
            'context' => $context,
        ]);
    }
}

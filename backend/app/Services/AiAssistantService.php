<?php

namespace App\Services;

use App\Models\AiLog;
use App\Models\ApplicationSetting;
use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class AiAssistantService
{
    public function isEnabled(): bool
    {
        return (bool) ApplicationSetting::getValue('ai_enabled', false);
    }

    public function generateReply(
        string $customerMessage,
        ?Contact $contact = null,
        ?Conversation $conversation = null,
        ?Message $sourceMessage = null
    ): array {
        $provider = (string) ApplicationSetting::getValue('ai_provider', config('whatsapp.ai.provider', 'openai'));
        $model = (string) ApplicationSetting::getValue('ai_model', config('whatsapp.ai.openai_model', 'gpt-4o-mini'));
        $fallback = (string) ApplicationSetting::getValue(
            'ai_fallback_response',
            'Thank you for your message. Let me connect you with a human team member who can assist further.'
        );

        $apiKey = (string) ApplicationSetting::getValue('ai_openai_api_key', '');
        if ($apiKey === '') {
            $apiKey = (string) config('whatsapp.ai.openai_api_key', '');
        }

        if ($apiKey === '') {
            $log = AiLog::create([
                'conversation_id' => $conversation?->id,
                'contact_id' => $contact?->id,
                'message_id' => $sourceMessage?->id,
                'provider' => $provider,
                'model' => $model,
                'prompt_excerpt' => Str::limit($customerMessage, 250),
                'response_text' => $fallback,
                'status' => 'fallback_no_key',
                'error_message' => 'AI API key is not configured.',
            ]);

            return ['reply' => $fallback, 'status' => 'fallback_no_key', 'log' => $log];
        }

        $systemPrompt = $this->buildSystemPrompt($contact);

        try {
            $baseUrl = rtrim((string) config('whatsapp.ai.openai_base_url', 'https://api.openai.com/v1'), '/');
            $response = Http::withToken($apiKey)
                ->timeout(20)
                ->post("{$baseUrl}/chat/completions", [
                    'model' => $model,
                    'temperature' => 0.3,
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => $customerMessage],
                    ],
                ]);

            if (! $response->successful()) {
                $err = $response->json('error.message') ?? $response->body();
                $log = AiLog::create([
                    'conversation_id' => $conversation?->id,
                    'contact_id' => $contact?->id,
                    'message_id' => $sourceMessage?->id,
                    'provider' => $provider,
                    'model' => $model,
                    'prompt_excerpt' => Str::limit($customerMessage, 250),
                    'response_text' => $fallback,
                    'status' => 'error',
                    'error_message' => Str::limit((string) $err, 500),
                ]);

                return ['reply' => $fallback, 'status' => 'error', 'log' => $log];
            }

            $reply = trim((string) $response->json('choices.0.message.content', ''));
            $tokens = (int) $response->json('usage.total_tokens', 0);

            if ($reply === '') {
                $reply = $fallback;
            }

            $log = AiLog::create([
                'conversation_id' => $conversation?->id,
                'contact_id' => $contact?->id,
                'message_id' => $sourceMessage?->id,
                'provider' => $provider,
                'model' => $model,
                'prompt_excerpt' => Str::limit($customerMessage, 250),
                'response_text' => $reply,
                'status' => 'success',
                'tokens_used' => $tokens ?: null,
            ]);

            return ['reply' => $reply, 'status' => 'success', 'log' => $log];
        } catch (\Throwable $e) {
            $log = AiLog::create([
                'conversation_id' => $conversation?->id,
                'contact_id' => $contact?->id,
                'message_id' => $sourceMessage?->id,
                'provider' => $provider,
                'model' => $model,
                'prompt_excerpt' => Str::limit($customerMessage, 250),
                'response_text' => $fallback,
                'status' => 'error',
                'error_message' => Str::limit($e->getMessage(), 500),
            ]);

            return ['reply' => $fallback, 'status' => 'error', 'log' => $log];
        }
    }

    protected function buildSystemPrompt(?Contact $contact): string
    {
        $businessName = (string) ApplicationSetting::getValue('business_name', 'Our Business');
        $businessHours = (string) ApplicationSetting::getValue('business_hours', '');
        $instructions = (string) ApplicationSetting::getValue('ai_system_instructions', '');
        $businessInfo = (string) ApplicationSetting::getValue('ai_business_info', '');
        $tone = (string) ApplicationSetting::getValue('ai_tone', 'professional and helpful');
        $fallback = (string) ApplicationSetting::getValue('ai_fallback_response', '');
        $faqs = ApplicationSetting::getValue('ai_faqs', []);

        $faqText = '';
        if (is_array($faqs)) {
            foreach ($faqs as $faq) {
                $q = trim((string) ($faq['question'] ?? ''));
                $a = trim((string) ($faq['answer'] ?? ''));
                if ($q !== '' && $a !== '') {
                    $faqText .= "Q: {$q}\nA: {$a}\n\n";
                }
            }
        }

        $contactLine = $contact ? "Customer name: {$contact->name}." : '';

        return trim(<<<PROMPT
{$instructions}

Tone: {$tone}.
Business Name: {$businessName}.
Working Hours: {$businessHours}.
{$contactLine}

Business Knowledge Base:
{$businessInfo}

Frequently Asked Questions:
{$faqText}

Strict rule: Only answer using the business knowledge base and FAQs above. Never invent prices, discounts, policies, or facts. If the answer is not in the provided information, respond with: "{$fallback}"
PROMPT);
    }
}

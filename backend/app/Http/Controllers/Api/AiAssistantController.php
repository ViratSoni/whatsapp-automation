<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiLog;
use App\Models\ApplicationSetting;
use App\Models\AuditLog;
use App\Services\AiAssistantService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AiAssistantController extends Controller
{
    public function __construct(
        protected AiAssistantService $aiAssistant
    ) {}

    public function config(): JsonResponse
    {
        $storedKey = (string) ApplicationSetting::getValue('ai_openai_api_key', '');
        $envKey = (string) config('whatsapp.ai.openai_api_key', '');
        $hasKey = $storedKey !== '' || $envKey !== '';

        return response()->json([
            'success' => true,
            'data' => [
                'ai_enabled' => (bool) ApplicationSetting::getValue('ai_enabled', false),
                'ai_provider' => (string) ApplicationSetting::getValue('ai_provider', 'openai'),
                'ai_model' => (string) ApplicationSetting::getValue('ai_model', 'gpt-4o-mini'),
                'ai_tone' => (string) ApplicationSetting::getValue('ai_tone', 'professional and helpful'),
                'ai_system_instructions' => (string) ApplicationSetting::getValue('ai_system_instructions', ''),
                'ai_business_info' => (string) ApplicationSetting::getValue('ai_business_info', ''),
                'ai_faqs' => ApplicationSetting::getValue('ai_faqs', []),
                'ai_fallback_response' => (string) ApplicationSetting::getValue('ai_fallback_response', ''),
                'has_api_key' => $hasKey,
                'logs' => AiLog::with('contact:id,name,whatsapp_number')->orderByDesc('id')->limit(30)->get(),
            ],
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'ai_enabled' => ['required', 'boolean'],
            'ai_provider' => ['required', 'string', 'max:64'],
            'ai_model' => ['required', 'string', 'max:64'],
            'ai_tone' => ['required', 'string', 'max:120'],
            'ai_system_instructions' => ['nullable', 'string', 'max:4000'],
            'ai_business_info' => ['nullable', 'string', 'max:8000'],
            'ai_faqs' => ['nullable', 'array'],
            'ai_faqs.*.question' => ['required_with:ai_faqs', 'string', 'max:500'],
            'ai_faqs.*.answer' => ['required_with:ai_faqs', 'string', 'max:2000'],
            'ai_fallback_response' => ['nullable', 'string', 'max:1000'],
            'ai_openai_api_key' => ['nullable', 'string', 'max:255'],
        ]);

        foreach (['ai_enabled', 'ai_provider', 'ai_model', 'ai_tone', 'ai_system_instructions', 'ai_business_info', 'ai_faqs', 'ai_fallback_response'] as $key) {
            if (array_key_exists($key, $validated)) {
                ApplicationSetting::setValue($key, $validated[$key] ?? '', 'ai', false);
            }
        }

        if (! empty($validated['ai_openai_api_key'])) {
            ApplicationSetting::setValue('ai_openai_api_key', $validated['ai_openai_api_key'], 'ai', true);
        }

        AuditLog::record('ai.config_updated', ApplicationSetting::class, null, ['ai_enabled' => $validated['ai_enabled']], $request);

        return $this->config();
    }

    public function test(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'prompt' => ['required', 'string', 'max:1000'],
        ]);

        $result = $this->aiAssistant->generateReply($validated['prompt']);

        return response()->json([
            'success' => true,
            'data' => [
                'reply' => $result['reply'],
                'status' => $result['status'],
                'log' => $result['log'],
            ],
        ]);
    }
}

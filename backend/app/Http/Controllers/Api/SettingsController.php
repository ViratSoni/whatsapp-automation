<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ApplicationSetting;
use App\Models\AuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SettingsController extends Controller
{
    public function index(): JsonResponse
    {
        $keys = [
            'business_name',
            'business_phone',
            'business_email',
            'business_hours',
            'business_address',
            'opt_out_keywords',
            'automation_enabled',
            'default_campaign_rate_limit',
            'notify_on_human_handover',
            'notify_on_disconnect',
        ];

        $settings = [];
        foreach ($keys as $key) {
            $settings[$key] = ApplicationSetting::getValue($key);
        }

        // Never return raw tokens or secrets to frontend
        $apiInfo = [
            'whatsapp_service_url' => config('whatsapp.service_url'),
            'internal_token_configured' => ! empty(config('whatsapp.internal_token')),
            'ai_provider' => ApplicationSetting::getValue('ai_provider', 'openai'),
            'ai_key_configured' => ! empty(ApplicationSetting::getValue('ai_openai_api_key')) || ! empty(config('whatsapp.ai.openai_api_key')),
        ];

        $auditLogs = AuditLog::with('user:id,name,email')
            ->orderByDesc('id')
            ->limit(25)
            ->get();

        return response()->json([
            'success' => true,
            'data' => [
                'settings' => $settings,
                'api_info' => $apiInfo,
                'audit_logs' => $auditLogs,
            ],
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'business_name' => ['required', 'string', 'max:160'],
            'business_phone' => ['nullable', 'string', 'max:32'],
            'business_email' => ['nullable', 'email', 'max:160'],
            'business_hours' => ['nullable', 'string', 'max:255'],
            'business_address' => ['nullable', 'string', 'max:500'],
            'opt_out_keywords' => ['sometimes', 'array'],
            'opt_out_keywords.*' => ['string', 'max:40'],
            'automation_enabled' => ['sometimes', 'boolean'],
            'default_campaign_rate_limit' => ['sometimes', 'integer', 'min:1', 'max:60'],
            'notify_on_human_handover' => ['sometimes', 'boolean'],
            'notify_on_disconnect' => ['sometimes', 'boolean'],
        ]);

        $groupMap = [
            'business_name' => 'business',
            'business_phone' => 'business',
            'business_email' => 'business',
            'business_hours' => 'business',
            'business_address' => 'business',
            'opt_out_keywords' => 'automation',
            'automation_enabled' => 'automation',
            'default_campaign_rate_limit' => 'automation',
            'notify_on_human_handover' => 'notifications',
            'notify_on_disconnect' => 'notifications',
        ];

        foreach ($validated as $key => $value) {
            ApplicationSetting::setValue($key, $value, $groupMap[$key] ?? 'general', false);
        }

        AuditLog::record('settings.updated', ApplicationSetting::class, null, array_keys($validated), $request);

        return $this->index();
    }
}

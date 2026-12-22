<?php

namespace Database\Seeders;

use App\Models\ApplicationSetting;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WhatsappConnection;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        User::firstOrCreate(
            ['email' => 'admin@whatsapp.local'],
            [
                'name' => 'Business Administrator',
                'password' => Hash::make('password'),
                'email_verified_at' => now(),
            ]
        );

        $defaultTenant = Tenant::first();
        if (! $defaultTenant) {
            $keyPair = Tenant::makeApiKeyPair();
            $defaultTenant = Tenant::create([
                'name' => 'Default Workspace',
                'slug' => 'default',
                'email' => 'admin@whatsapp.local',
                'status' => 'active',
                'api_key_prefix' => $keyPair['prefix'],
                'api_key_hash' => $keyPair['hash'],
                'rate_limit_per_minute' => 120,
            ]);
        }

        WhatsappConnection::firstOrCreate(
            ['tenant_id' => $defaultTenant->id],
            [
                'account_key' => $defaultTenant->accountKey(),
                'status' => 'disconnected',
            ]
        );

        $defaults = [
            ['business_name', 'My Business', 'business', false],
            ['business_phone', '', 'business', false],
            ['business_email', 'admin@whatsapp.local', 'business', false],
            ['business_hours', 'Monday to Saturday, 9:00 AM - 7:00 PM', 'business', false],
            ['business_address', '', 'business', false],
            ['opt_out_keywords', ['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'CANCEL'], 'automation', false],
            ['automation_enabled', true, 'automation', false],
            ['default_campaign_rate_limit', 20, 'automation', false],
            ['notify_on_human_handover', true, 'notifications', false],
            ['notify_on_disconnect', true, 'notifications', false],
            ['ai_enabled', false, 'ai', false],
            ['ai_provider', 'openai', 'ai', false],
            ['ai_model', 'gpt-4o-mini', 'ai', false],
            ['ai_tone', 'professional and helpful', 'ai', false],
            ['ai_system_instructions', 'You are a helpful customer support assistant. Answer strictly using the provided business information and FAQs. Never invent prices, policies, or promises.', 'ai', false],
            ['ai_business_info', '', 'ai', false],
            ['ai_faqs', [], 'ai', false],
            ['ai_fallback_response', 'Thank you for your message. Let me connect you with a human team member who can assist further.', 'ai', false],
        ];

        foreach ($defaults as [$key, $value, $group, $encrypt]) {
            if (! ApplicationSetting::where('tenant_id', $defaultTenant->id)->where('key', $key)->exists()) {
                ApplicationSetting::setValue($key, $value, $group, $encrypt, $defaultTenant->id);
            }
        }
    }
}

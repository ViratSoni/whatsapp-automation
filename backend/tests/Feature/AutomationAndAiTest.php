<?php

namespace Tests\Feature;

use App\Models\ApplicationSetting;
use App\Models\AutomationExecution;
use App\Models\AutomationRule;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class AutomationAndAiTest extends TestCase
{
    use RefreshDatabase;

    protected User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create();
        config(['whatsapp.internal_token' => 'test-secret-token']);
        config(['whatsapp.service_url' => 'http://127.0.0.1:3001']);
    }

    public function test_keyword_automation_executes_reply_and_prevents_duplicates_and_human_takeover(): void
    {
        Http::fake([
            'http://127.0.0.1:3001/api/accounts/default/send-message' => Http::response([
                'success' => true,
                'data' => ['whatsapp_message_id' => 'AUTO_OUT_001', 'status' => 'sent'],
            ]),
        ]);

        AutomationRule::create([
            'name' => 'Price Inquiry Reply',
            'trigger_type' => 'keyword_detected',
            'trigger_config' => ['keywords' => ['PRICE']],
            'conditions' => [['type' => 'automation_enabled']],
            'actions' => [
                ['type' => 'send_text', 'text' => 'Hi {{name}}, please let us know which service you are interested in.'],
                ['type' => 'add_tag', 'tag_name' => 'pricing-lead'],
            ],
            'is_active' => true,
            'cooldown_seconds' => 300,
            'stop_on_match' => true,
        ]);

        // Customer sends PRICE
        $this->withHeaders(['X-Internal-Token' => 'test-secret-token'])
            ->postJson('/api/internal/whatsapp/events', [
                'event' => 'messages.upsert',
                'payload' => [
                    'whatsapp_message_id' => 'IN_PRICE_1',
                    'remote_jid' => '919777766665@s.whatsapp.net',
                    'phone_number' => '919777766665',
                    'from_me' => false,
                    'push_name' => 'Priya',
                    'type' => 'text',
                    'content' => 'What is the PRICE?',
                ],
            ])->assertOk();

        $this->assertSame(1, AutomationExecution::count());
        $this->assertSame('completed', AutomationExecution::first()->status);
        $this->assertDatabaseHas('tags', ['name' => 'pricing-lead']);
        $this->assertDatabaseHas('messages', [
            'direction' => 'outgoing',
            'content' => 'Hi Priya, please let us know which service you are interested in.',
        ]);

        // Cooldown prevents immediate re-trigger on second message
        $this->withHeaders(['X-Internal-Token' => 'test-secret-token'])
            ->postJson('/api/internal/whatsapp/events', [
                'event' => 'messages.upsert',
                'payload' => [
                    'whatsapp_message_id' => 'IN_PRICE_2',
                    'remote_jid' => '919777766665@s.whatsapp.net',
                    'phone_number' => '919777766665',
                    'from_me' => false,
                    'push_name' => 'Priya',
                    'type' => 'text',
                    'content' => 'PRICE again',
                ],
            ])->assertOk();

        $this->assertSame(1, AutomationExecution::count());

        // Human takeover pauses automation even without cooldown
        $conv = Conversation::first();
        $conv->update(['human_takeover' => true]);
        AutomationRule::query()->update(['cooldown_seconds' => 0]);

        $this->withHeaders(['X-Internal-Token' => 'test-secret-token'])
            ->postJson('/api/internal/whatsapp/events', [
                'event' => 'messages.upsert',
                'payload' => [
                    'whatsapp_message_id' => 'IN_PRICE_3',
                    'remote_jid' => '919777766665@s.whatsapp.net',
                    'phone_number' => '919777766665',
                    'from_me' => false,
                    'push_name' => 'Priya',
                    'type' => 'text',
                    'content' => 'PRICE please',
                ],
            ])->assertOk();

        $this->assertSame(1, AutomationExecution::count());
        $this->assertSame(4, Message::count()); // 3 incoming + 1 automated reply
    }

    public function test_ai_fallback_works_without_openai_key_and_settings_never_leak_tokens(): void
    {
        ApplicationSetting::setValue('ai_fallback_response', 'Please hold for a human agent.', 'ai');

        $this->actingAs($this->admin)
            ->postJson('/api/ai/test', ['prompt' => 'What are your hours?'])
            ->assertOk()
            ->assertJsonPath('data.status', 'fallback_no_key')
            ->assertJsonPath('data.reply', 'Please hold for a human agent.');

        $settingsRes = $this->actingAs($this->admin)
            ->getJson('/api/settings')
            ->assertOk();

        $this->assertArrayNotHasKey('internal_token', $settingsRes->json('data.api_info'));
        $this->assertStringNotContainsString('test-secret-token', $settingsRes->getContent());
    }

    public function test_creating_and_updating_automation_via_api_preserves_all_action_and_condition_fields(): void
    {
        $createRes = $this->actingAs($this->admin)
            ->postJson('/api/automations', [
                'name' => 'Car Price Reply',
                'trigger_type' => 'keyword_detected',
                'trigger_config' => ['keywords' => ['price']],
                'conditions' => [
                    ['type' => 'keyword_contains', 'value' => 'price'],
                ],
                'actions' => [
                    ['type' => 'send_text', 'text' => 'Hello {{name}}, price for car is 500'],
                    ['type' => 'add_tag', 'tag_name' => 'car-lead'],
                    ['type' => 'wait_duration', 'seconds' => 15],
                ],
                'cooldown_seconds' => 0,
                'is_active' => true,
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.actions.0.text', 'Hello {{name}}, price for car is 500')
            ->assertJsonPath('data.actions.1.tag_name', 'car-lead')
            ->assertJsonPath('data.actions.2.seconds', 15)
            ->assertJsonPath('data.conditions.0.value', 'price');

        $ruleId = $createRes->json('data.id');

        $this->actingAs($this->admin)
            ->putJson("/api/automations/{$ruleId}", [
                'actions' => [
                    ['type' => 'send_text', 'text' => 'Hello {{name}}, updated car price is 550'],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('data.actions.0.text', 'Hello {{name}}, updated car price is 550');
    }
}

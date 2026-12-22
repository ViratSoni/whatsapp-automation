<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\User;
use App\Models\WhatsappConnection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class MultiTenantSaasTest extends TestCase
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

    public function test_public_v1_api_blocks_missing_invalid_and_suspended_keys(): void
    {
        $this->getJson('/api/v1/whatsapp/status')->assertStatus(401);
        $this->postJson('/api/v1/whatsapp/connect')->assertStatus(401);
        $this->withHeaders(['Authorization' => 'Bearer wp_live_bogus'])->getJson('/api/v1/whatsapp/status')->assertStatus(401);

        $createRes = $this->actingAs($this->admin)
            ->postJson('/api/tenants', [
                'name' => 'Clinic Alpha',
                'whatsapp_number' => '+91 98111-10001',
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.tenant.whatsapp_number', '919811110001');

        $tenantId = $createRes->json('data.tenant.id');
        $secretKey = $createRes->json('data.api_secret_key');
        $this->assertStringStartsWith('wp_live_', $secretKey);

        // Secret key is never returned in GET /api/tenants
        $listRes = $this->actingAs($this->admin)->getJson('/api/tenants')->assertOk();
        $this->assertStringNotContainsString($secretKey, $listRes->getContent());

        // Admin can reveal/copy the encrypted key on demand
        $this->actingAs($this->admin)
            ->postJson("/api/tenants/{$tenantId}/reveal-key")
            ->assertOk()
            ->assertJsonPath('data.api_secret_key', $secretKey);

        // Suspend tenant -> 403
        $this->actingAs($this->admin)
            ->putJson("/api/tenants/{$tenantId}", ['status' => 'suspended'])
            ->assertOk();

        $this->withHeaders(['Authorization' => 'Bearer '.$secretKey])
            ->getJson('/api/v1/whatsapp/status')
            ->assertStatus(403);
    }

    public function test_one_whatsapp_number_is_strictly_enforced_per_account(): void
    {
        Http::fake([
            'http://127.0.0.1:3001/api/accounts/*/disconnect' => Http::response(['success' => true, 'data' => ['status' => 'logged_out']]),
        ]);

        $resA = $this->actingAs($this->admin)
            ->postJson('/api/tenants', [
                'name' => 'Customer One',
                'whatsapp_number' => '919811110001',
            ])
            ->assertStatus(201);

        $tenantAId = $resA->json('data.tenant.id');

        // Creating a second account with the same normalized number is blocked
        $this->actingAs($this->admin)
            ->postJson('/api/tenants', [
                'name' => 'Customer Duplicate',
                'whatsapp_number' => '+91 98111-10001',
            ])
            ->assertStatus(422);

        $resB = $this->actingAs($this->admin)
            ->postJson('/api/tenants', [
                'name' => 'Customer Two',
                'whatsapp_number' => '919811110002',
            ])
            ->assertStatus(201);

        $tenantBId = $resB->json('data.tenant.id');

        // Updating Customer Two to Customer One's number is also blocked
        $this->actingAs($this->admin)
            ->putJson("/api/tenants/{$tenantBId}", ['whatsapp_number' => '919811110001'])
            ->assertStatus(422);

        // If someone scans QR for Customer A using a mismatched phone number, reject & unlink
        $this->withHeaders(['X-Internal-Token' => 'test-secret-token'])
            ->postJson('/api/internal/whatsapp/events', [
                'event' => 'connection.update',
                'payload' => [
                    'account_key' => 'tenant_'.$tenantAId,
                    'status' => 'connected',
                    'phone_number' => '919999999999',
                ],
            ])->assertOk();

        $connA = WhatsappConnection::where('tenant_id', $tenantAId)->firstOrFail();
        $this->assertSame('connection_error', $connA->status);
        $this->assertNull($connA->phone_number);
        $this->assertStringContainsString('does not match', (string) $connA->last_error);

        // Scanning with the matching registered number succeeds
        $this->withHeaders(['X-Internal-Token' => 'test-secret-token'])
            ->postJson('/api/internal/whatsapp/events', [
                'event' => 'connection.update',
                'payload' => [
                    'account_key' => 'tenant_'.$tenantAId,
                    'status' => 'connected',
                    'phone_number' => '919811110001',
                ],
            ])->assertOk();

        $connA->refresh();
        $this->assertSame('connected', $connA->status);
        $this->assertSame('919811110001', $connA->phone_number);
    }

    public function test_key_rotation_invalidates_old_key_and_isolates_qr_and_messages_per_tenant(): void
    {
        Http::fake([
            'http://127.0.0.1:3001/api/accounts/tenant_2/connect' => Http::response([
                'success' => true,
                'data' => ['account_key' => 'tenant_2', 'status' => 'waiting_for_qr', 'qr_code' => 'QR_TENANT_2'],
            ]),
            'http://127.0.0.1:3001/api/accounts/tenant_3/connect' => Http::response([
                'success' => true,
                'data' => ['account_key' => 'tenant_3', 'status' => 'waiting_for_qr', 'qr_code' => 'QR_TENANT_3'],
            ]),
            'http://127.0.0.1:3001/api/accounts/tenant_2/send-message' => Http::response([
                'success' => true,
                'data' => ['account_key' => 'tenant_2', 'whatsapp_message_id' => 'T2_MSG_1', 'status' => 'sent'],
            ]),
            'http://127.0.0.1:3001/api/accounts/tenant_3/send-message' => Http::response([
                'success' => true,
                'data' => ['account_key' => 'tenant_3', 'whatsapp_message_id' => 'T3_MSG_1', 'status' => 'sent'],
            ]),
            'https://customer-a.test/webhook' => Http::response(['ok' => true], 200),
        ]);

        $resA = $this->actingAs($this->admin)->postJson('/api/tenants', [
            'name' => 'Customer A',
            'whatsapp_number' => '919811110010',
            'webhook_url' => 'https://customer-a.test/webhook',
        ])->assertStatus(201);

        $resB = $this->actingAs($this->admin)->postJson('/api/tenants', [
            'name' => 'Customer B',
            'whatsapp_number' => '919811110020',
        ])->assertStatus(201);

        $tenantAId = $resA->json('data.tenant.id');
        $keyA = $resA->json('data.api_secret_key');
        $webhookSecretA = $resA->json('data.webhook_secret');
        $keyB = $resB->json('data.api_secret_key');

        // Each customer receives only their own QR code
        $this->withHeaders(['Authorization' => 'Bearer '.$keyA])
            ->postJson('/api/v1/whatsapp/connect')
            ->assertOk()
            ->assertJsonPath('data.qr_code', 'QR_TENANT_2');

        $this->withHeaders(['Authorization' => 'Bearer '.$keyB])
            ->postJson('/api/v1/whatsapp/connect')
            ->assertOk()
            ->assertJsonPath('data.qr_code', 'QR_TENANT_3');

        // Both customers can message the exact same phone number independently
        $this->withHeaders(['Authorization' => 'Bearer '.$keyA])
            ->postJson('/api/v1/messages/send', ['phone_number' => '919033802545', 'content' => 'From A'])
            ->assertOk()
            ->assertJsonPath('data.whatsapp_message_id', 'T2_MSG_1');

        $this->withHeaders(['Authorization' => 'Bearer '.$keyB])
            ->postJson('/api/v1/messages/send', ['phone_number' => '919033802545', 'content' => 'From B'])
            ->assertOk()
            ->assertJsonPath('data.whatsapp_message_id', 'T3_MSG_1');

        $this->assertSame(2, Contact::withoutGlobalScope('tenant')->where('whatsapp_number', '919033802545')->count());

        // Customer A cannot see Customer B's messages
        $convA = $this->withHeaders(['Authorization' => 'Bearer '.$keyA])->getJson('/api/v1/conversations')->assertOk();
        $this->assertCount(1, $convA->json('data.data'));
        $this->assertSame('From A', $convA->json('data.data.0.last_message_preview'));

        // Incoming Baileys webhook for tenant_2 routes strictly to Customer A and triggers signed outbound webhook
        $this->withHeaders(['X-Internal-Token' => 'test-secret-token'])
            ->postJson('/api/internal/whatsapp/events', [
                'event' => 'messages.upsert',
                'payload' => [
                    'account_key' => 'tenant_2',
                    'whatsapp_message_id' => 'IN_A_1',
                    'remote_jid' => '919033802545@s.whatsapp.net',
                    'phone_number' => '919033802545',
                    'from_me' => false,
                    'push_name' => 'Shared Contact',
                    'type' => 'text',
                    'content' => 'Reply to Customer A',
                ],
            ])->assertOk();

        Http::assertSent(function ($request) use ($webhookSecretA) {
            if ($request->url() !== 'https://customer-a.test/webhook') {
                return false;
            }
            $expectedSig = 'sha256='.hash_hmac('sha256', $request->body(), $webhookSecretA);

            return $request->header('X-Webhook-Signature')[0] === $expectedSig;
        });

        // Rotate Customer A key -> old key fails immediately, new key works
        $rot = $this->actingAs($this->admin)->postJson("/api/tenants/{$tenantAId}/rotate-key")->assertOk();
        $newKeyA = $rot->json('data.api_secret_key');

        $this->withHeaders(['Authorization' => 'Bearer '.$keyA])->getJson('/api/v1/account')->assertStatus(401);
        $this->withHeaders(['Authorization' => 'Bearer '.$newKeyA])->getJson('/api/v1/account')->assertOk();
    }

    public function test_public_v1_supports_pdf_media_message_statuses_templates_automations_reports_and_postman(): void
    {
        Http::fake([
            'http://127.0.0.1:3001/api/accounts/tenant_2/send-media' => Http::response([
                'success' => true,
                'data' => ['account_key' => 'tenant_2', 'whatsapp_message_id' => 'T2_PDF_1', 'status' => 'sent'],
            ]),
        ]);

        $res = $this->actingAs($this->admin)->postJson('/api/tenants', [
            'name' => 'Invoice Co',
            'whatsapp_number' => '919811110055',
        ])->assertStatus(201);

        $key = $res->json('data.api_secret_key');

        // Send PDF via JSON base64
        $pdfRes = $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->postJson('/api/v1/messages/send', [
                'phone_number' => '919033802545',
                'content' => 'Your invoice PDF',
                'media_base64' => base64_encode('%PDF-1.4 dummy pdf content'),
                'media_mime' => 'application/pdf',
                'media_filename' => 'invoice-101.pdf',
            ])
            ->assertOk()
            ->assertJsonPath('data.type', 'document')
            ->assertJsonPath('data.media_mime', 'application/pdf')
            ->assertJsonPath('data.media_name', 'invoice-101.pdf')
            ->assertJsonPath('data.status', 'sent');

        $messageId = $pdfRes->json('data.id');

        // Check message status endpoints
        $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->getJson("/api/v1/messages/{$messageId}")
            ->assertOk()
            ->assertJsonPath('data.status', 'sent')
            ->assertJsonPath('data.whatsapp_message_id', 'T2_PDF_1');

        $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->getJson('/api/v1/messages?status=sent')
            ->assertOk()
            ->assertJsonCount(1, 'data.data');

        // Templates, automations, reports & webhooks under v1
        $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->postJson('/api/v1/templates', [
                'name' => 'Welcome',
                'body' => 'Hi {{name}}!',
            ])->assertStatus(201);

        $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->postJson('/api/v1/automations', [
                'name' => 'Greeting',
                'trigger_type' => 'first_message',
                'actions' => [['type' => 'send_text', 'text' => 'Hello!']],
            ])->assertStatus(201);

        $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->getJson('/api/v1/reports')
            ->assertOk()
            ->assertJsonPath('data.summary.outgoing_messages', 1);

        $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->getJson('/api/v1/webhooks')
            ->assertOk();

        // Admin can download Postman collection JSON
        $this->actingAs($this->admin)
            ->get('/api/tenants/postman-collection')
            ->assertOk()
            ->assertJsonPath('info.name', 'WhatsApp Automation SaaS API (v1)');
    }

    public function test_customer_can_enable_busy_mode_and_simulate_automation_via_v1_api(): void
    {
        Http::fake([
            'http://127.0.0.1:3001/api/accounts/tenant_2/send-message' => Http::response([
                'success' => true,
                'data' => ['account_key' => 'tenant_2', 'whatsapp_message_id' => 'BUSY_OUT_1', 'status' => 'sent'],
            ]),
        ]);

        $res = $this->actingAs($this->admin)->postJson('/api/tenants', [
            'name' => 'Busy Clinic',
            'whatsapp_number' => '919811110099',
        ])->assertStatus(201);

        $key = $res->json('data.api_secret_key');

        // Enable Busy/Away mode via customer API
        $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->postJson('/api/v1/automations/busy-mode', [
                'enabled' => true,
                'message' => 'Hi {{name}}, Dr. Patel is in surgery and will reply soon.',
                'cooldown_minutes' => 30,
            ])
            ->assertOk()
            ->assertJsonPath('data.away_mode_enabled', true);

        // Dry-run simulation shows away_mode_would_run = true
        $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->postJson('/api/v1/automations/simulate', [
                'phone_number' => '919033802545',
                'content' => 'Are you available today?',
                'send_real_reply' => false,
            ])
            ->assertOk()
            ->assertJsonPath('data.away_mode_would_run', true);

        // Live simulation triggers busy auto-reply on behalf of customer
        $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->postJson('/api/v1/automations/simulate', [
                'phone_number' => '919033802545',
                'name' => 'Amit',
                'content' => 'Are you available today?',
                'send_real_reply' => true,
            ])
            ->assertOk()
            ->assertJsonPath('data.automated_replies.0.content', 'Hi Amit, Dr. Patel is in surgery and will reply soon.');

        // Customer can also configure AI knowledge base via v1 API
        $this->withHeaders(['Authorization' => 'Bearer '.$key])
            ->putJson('/api/v1/ai/config', [
                'ai_enabled' => true,
                'ai_provider' => 'openai',
                'ai_model' => 'gpt-4o-mini',
                'ai_tone' => 'warm',
                'ai_business_info' => 'Open 9am-6pm',
                'ai_faqs' => [['question' => 'Hours?', 'answer' => '9am to 6pm']],
                'ai_fallback_response' => 'We will reply shortly.',
            ])
            ->assertOk()
            ->assertJsonPath('data.ai_enabled', true);
    }
}

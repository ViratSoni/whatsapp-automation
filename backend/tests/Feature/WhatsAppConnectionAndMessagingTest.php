<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\Message;
use App\Models\User;
use App\Models\WhatsappConnection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WhatsAppConnectionAndMessagingTest extends TestCase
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

    public function test_internal_webhook_requires_valid_internal_token(): void
    {
        $this->postJson('/api/internal/whatsapp/events', [
            'event' => 'connection.update',
            'payload' => ['status' => 'connected'],
        ])->assertStatus(401);

        $this->withHeaders(['X-Internal-Token' => 'wrong'])
            ->postJson('/api/internal/whatsapp/events', [
                'event' => 'connection.update',
                'payload' => ['status' => 'connected'],
            ])->assertStatus(401);
    }

    public function test_whatsapp_connect_status_and_disconnect_with_mocked_baileys(): void
    {
        Http::fake([
            'http://127.0.0.1:3001/api/accounts/default/connect' => Http::response([
                'success' => true,
                'data' => [
                    'status' => 'waiting_for_qr',
                    'qr_code' => 'data:image/png;base64,FAKEQR',
                ],
            ]),
            'http://127.0.0.1:3001/api/accounts/default/status' => Http::response([
                'success' => true,
                'data' => [
                    'status' => 'connected',
                    'phone_number' => '919999888877',
                    'display_name' => 'Demo Business',
                ],
            ]),
            'http://127.0.0.1:3001/api/accounts/default/disconnect' => Http::response([
                'success' => true,
                'data' => [
                    'status' => 'disconnected',
                ],
            ]),
        ]);

        $this->actingAs($this->admin)
            ->postJson('/api/whatsapp/connect')
            ->assertOk()
            ->assertJsonPath('data.status', 'waiting_for_qr')
            ->assertJsonPath('data.qr_code', 'data:image/png;base64,FAKEQR');

        $this->actingAs($this->admin)
            ->getJson('/api/whatsapp/status')
            ->assertOk()
            ->assertJsonPath('data.status', 'connected')
            ->assertJsonPath('data.phone_number', '919999888877');

        $this->actingAs($this->admin)
            ->postJson('/api/whatsapp/disconnect', ['logout' => false])
            ->assertOk()
            ->assertJsonPath('data.status', 'disconnected');
    }

    public function test_session_restoration_webhook_updates_connection_state(): void
    {
        $this->withHeaders(['X-Internal-Token' => 'test-secret-token'])
            ->postJson('/api/internal/whatsapp/events', [
                'event' => 'connection.update',
                'payload' => [
                    'status' => 'connected',
                    'phone_number' => '15551234567',
                    'display_name' => 'Restored Account',
                ],
            ])->assertOk();

        $conn = WhatsappConnection::current();
        $this->assertSame('connected', $conn->status);
        $this->assertSame('15551234567', $conn->phone_number);
    }

    public function test_incoming_message_processing_and_duplicate_prevention(): void
    {
        $payload = [
            'event' => 'messages.upsert',
            'payload' => [
                'whatsapp_message_id' => 'WA_MSG_UNIQUE_001',
                'remote_jid' => '919811112222@s.whatsapp.net',
                'phone_number' => '919811112222',
                'from_me' => false,
                'push_name' => 'Alice Customer',
                'type' => 'text',
                'content' => 'Hello, I need help!',
                'timestamp' => now()->toIso8601String(),
            ],
        ];

        $this->withHeaders(['X-Internal-Token' => 'test-secret-token'])
            ->postJson('/api/internal/whatsapp/events', $payload)
            ->assertOk();

        // Duplicate delivery of same whatsapp_message_id must be ignored
        $this->withHeaders(['X-Internal-Token' => 'test-secret-token'])
            ->postJson('/api/internal/whatsapp/events', $payload)
            ->assertOk();

        $this->assertDatabaseCount('contacts', 1);
        $this->assertDatabaseCount('conversations', 1);
        $this->assertDatabaseCount('messages', 1);

        $contact = Contact::first();
        $this->assertSame('Alice Customer', $contact->name);
        $this->assertSame('opted_in', $contact->consent_status);

        // Delivery status update via webhook
        $this->withHeaders(['X-Internal-Token' => 'test-secret-token'])
            ->postJson('/api/internal/whatsapp/events', [
                'event' => 'messages.update',
                'payload' => [
                    'whatsapp_message_id' => 'WA_MSG_UNIQUE_001',
                    'status' => 'read',
                ],
            ])->assertOk();

        $this->assertSame('read', Message::first()->status);
    }

    public function test_sending_text_message_via_api_and_handling_baileys_failure(): void
    {
        Http::fake([
            'http://127.0.0.1:3001/api/accounts/default/send-message' => Http::sequence()
                ->push(['success' => true, 'data' => ['whatsapp_message_id' => 'OUT_001', 'status' => 'sent']])
                ->push(['success' => false, 'message' => 'WhatsApp is not connected.'], 409),
        ]);

        $this->actingAs($this->admin)
            ->postJson('/api/messages/send', [
                'phone_number' => '919800001111',
                'content' => 'Welcome aboard!',
            ])
            ->assertOk()
            ->assertJsonPath('data.whatsapp_message_id', 'OUT_001')
            ->assertJsonPath('data.status', 'sent');

        $this->actingAs($this->admin)
            ->postJson('/api/messages/send', [
                'phone_number' => '919800001111',
                'content' => 'Second attempt while disconnected',
            ])
            ->assertStatus(502)
            ->assertJsonPath('data.status', 'failed');
    }
}

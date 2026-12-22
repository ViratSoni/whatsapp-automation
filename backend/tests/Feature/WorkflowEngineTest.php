<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\Tenant;
use App\Models\WhatsappConnection;
use App\Models\Workflow;
use App\Models\WorkflowExecution;
use App\Services\AutomationEngine;
use App\Services\TenantContext;
use App\Services\Workflow\SsrfGuard;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use Tests\TestCase;

class WorkflowEngineTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Http::fake([
            'http://127.0.0.1:3001/*' => Http::response(['success' => true, 'data' => ['id' => 'wa_msg_1']], 200),
            'https://api.example.com/orders/*' => Http::response(['status' => 'shipped', 'tracking' => 'TRK-999'], 200),
        ]);
    }

    protected function makeTenantWithContact(bool $workflowsEnabled = true): array
    {
        $tenant = Tenant::create([
            'name' => 'Acme SaaS',
            'slug' => 'acme-'.uniqid(),
            'whatsapp_number' => '919876543210',
            'status' => 'active',
            'workflows_enabled' => $workflowsEnabled,
            'api_key_prefix' => 'wp_test_'.uniqid(),
            'api_key_hash' => hash('sha256', uniqid()),
            'rate_limit_per_minute' => 60,
        ]);

        WhatsappConnection::create([
            'tenant_id' => $tenant->id,
            'account_key' => $tenant->accountKey(),
            'status' => 'connected',
            'phone_number' => '919876543210',
        ]);

        app(TenantContext::class)->set($tenant);

        $contact = Contact::create([
            'name' => 'Virat',
            'whatsapp_number' => '919999888877',
            'source' => 'whatsapp_incoming',
            'consent_status' => 'opted_in',
        ]);

        $conversation = Conversation::create([
            'contact_id' => $contact->id,
            'remote_jid' => '919999888877@s.whatsapp.net',
            'status' => 'open',
        ]);

        return [$tenant, $contact, $conversation];
    }

    public function test_workflows_are_skipped_when_tenant_flag_is_disabled(): void
    {
        [$tenant, $contact, $conversation] = $this->makeTenantWithContact(false);

        Workflow::create([
            'name' => 'Order Flow',
            'is_active' => true,
            'trigger_type' => 'message_received',
            'graph_json' => [
                'nodes' => [
                    ['id' => 'n1', 'type' => 'trigger_message', 'data' => ['match' => 'any']],
                    ['id' => 'n2', 'type' => 'wa_send_text', 'data' => ['text' => 'Should not fire']],
                ],
                'edges' => [['source' => 'n1', 'target' => 'n2']],
            ],
        ]);

        $incoming = Message::create([
            'conversation_id' => $conversation->id,
            'contact_id' => $contact->id,
            'direction' => 'incoming',
            'type' => 'text',
            'remote_jid' => $conversation->remote_jid,
            'content' => 'hello',
            'status' => 'received',
            'sent_at' => now(),
        ]);

        app(AutomationEngine::class)->handleIncomingMessage($incoming, $contact, $conversation);

        $this->assertEquals(0, WorkflowExecution::count());
    }

    public function test_branching_http_and_if_workflow_executes_and_interpolates_variables(): void
    {
        [$tenant, $contact, $conversation] = $this->makeTenantWithContact(true);

        Workflow::create([
            'name' => 'Order Status Lookup',
            'is_active' => true,
            'trigger_type' => 'message_received',
            'graph_json' => [
                'nodes' => [
                    ['id' => 'n1', 'type' => 'trigger_message', 'data' => ['match' => 'contains', 'keyword' => 'order']],
                    ['id' => 'n2', 'type' => 'http_request', 'data' => ['method' => 'GET', 'url' => 'https://api.example.com/orders/{{contact.phone}}']],
                    ['id' => 'n3', 'type' => 'if_condition', 'data' => ['left' => '{{nodes.n2.body.status}}', 'operator' => '==', 'right' => 'shipped']],
                    ['id' => 'n4', 'type' => 'wa_send_text', 'data' => ['text' => 'Hi {{contact.name}}, tracking: {{nodes.n2.body.tracking}}']],
                ],
                'edges' => [
                    ['source' => 'n1', 'target' => 'n2'],
                    ['source' => 'n2', 'target' => 'n3'],
                    ['source' => 'n3', 'sourceHandle' => 'true', 'target' => 'n4'],
                ],
            ],
        ]);

        $incoming = Message::create([
            'conversation_id' => $conversation->id,
            'contact_id' => $contact->id,
            'direction' => 'incoming',
            'type' => 'text',
            'remote_jid' => $conversation->remote_jid,
            'content' => 'Where is my order?',
            'status' => 'received',
            'sent_at' => now(),
        ]);

        app(AutomationEngine::class)->handleIncomingMessage($incoming, $contact, $conversation);

        $execution = WorkflowExecution::first();
        $this->assertNotNull($execution);
        $this->assertEquals('completed', $execution->status);
        $this->assertEquals(4, $execution->steps_executed);

        $outgoing = Message::where('direction', 'outgoing')->latest('id')->first();
        $this->assertNotNull($outgoing);
        $this->assertEquals('Hi Virat, tracking: TRK-999', $outgoing->content);
    }

    public function test_wait_for_reply_pauses_and_resumes_on_next_incoming_message(): void
    {
        [$tenant, $contact, $conversation] = $this->makeTenantWithContact(true);

        Workflow::create([
            'name' => 'Lead Qualification',
            'is_active' => true,
            'trigger_type' => 'message_received',
            'graph_json' => [
                'nodes' => [
                    ['id' => 'n1', 'type' => 'trigger_message', 'data' => ['match' => 'exact', 'keyword' => 'start']],
                    ['id' => 'n2', 'type' => 'wa_send_text', 'data' => ['text' => 'What is your city?']],
                    ['id' => 'n3', 'type' => 'wait_reply', 'data' => ['save_as' => 'city', 'timeout_seconds' => 0]],
                    ['id' => 'n4', 'type' => 'wa_send_text', 'data' => ['text' => 'Great! We serve {{variables.city}}.']],
                ],
                'edges' => [
                    ['source' => 'n1', 'target' => 'n2'],
                    ['source' => 'n2', 'target' => 'n3'],
                    ['source' => 'n3', 'sourceHandle' => 'reply', 'target' => 'n4'],
                ],
            ],
        ]);

        $msg1 = Message::create([
            'conversation_id' => $conversation->id,
            'contact_id' => $contact->id,
            'direction' => 'incoming',
            'type' => 'text',
            'remote_jid' => $conversation->remote_jid,
            'content' => 'start',
            'status' => 'received',
            'sent_at' => now(),
        ]);

        app(AutomationEngine::class)->handleIncomingMessage($msg1, $contact, $conversation);

        $execution = WorkflowExecution::first();
        $this->assertEquals('waiting_reply', $execution->status);
        $this->assertEquals('n3', $execution->current_node_id);

        // User replies with their city
        $msg2 = Message::create([
            'conversation_id' => $conversation->id,
            'contact_id' => $contact->id,
            'direction' => 'incoming',
            'type' => 'text',
            'remote_jid' => $conversation->remote_jid,
            'content' => 'Mumbai',
            'status' => 'received',
            'sent_at' => now(),
        ]);

        app(AutomationEngine::class)->handleIncomingMessage($msg2, $contact, $conversation);

        $execution->refresh();
        $this->assertEquals('completed', $execution->status);

        $outgoing = Message::where('direction', 'outgoing')->latest('id')->first();
        $this->assertEquals('Great! We serve Mumbai.', $outgoing->content);
    }

    public function test_ssrf_guard_blocks_internal_whatsapp_service_and_private_ips(): void
    {
        $guard = new SsrfGuard;

        $this->expectException(InvalidArgumentException::class);
        $guard->assertSafeUrl('http://127.0.0.1:3001/sessions/default/send');
    }

    public function test_simulated_test_run_completes_without_sending_whatsapp_messages(): void
    {
        [$tenant] = $this->makeTenantWithContact(true);

        $workflow = Workflow::create([
            'name' => 'Simulated Car Rental',
            'is_active' => true,
            'trigger_type' => 'message_received',
            'graph_json' => [
                'nodes' => [
                    ['id' => 'n1', 'type' => 'trigger_message', 'data' => ['match' => 'any']],
                    ['id' => 'n2', 'type' => 'wa_send_text', 'data' => ['text' => 'Hi {{trigger.text}}']],
                ],
                'edges' => [['source' => 'n1', 'target' => 'n2']],
            ],
        ]);

        $admin = \App\Models\User::factory()->create();

        $this->actingAs($admin)
            ->withHeaders(['X-Tenant-Id' => (string) $tenant->id])
            ->postJson("/api/workflows/{$workflow->id}/test", ['text' => 'I want to rent a car'])
            ->assertOk();

        $execution = WorkflowExecution::withoutGlobalScopes()->where('workflow_id', $workflow->id)->first();
        $this->assertNotNull($execution);
        $this->assertEquals('completed', $execution->status);
        $this->assertNull($execution->error_message);
        $this->assertEquals(0, Message::withoutGlobalScopes()->where('direction', 'outgoing')->count());
    }
}

<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Models\Contact;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class CampaignAndReportsTest extends TestCase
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

    public function test_campaign_targets_only_opted_in_contacts_and_updates_counters(): void
    {
        Http::fake([
            'http://127.0.0.1:3001/api/accounts/default/send-message' => Http::response([
                'success' => true,
                'data' => ['whatsapp_message_id' => 'CAMP_MSG_1', 'status' => 'sent'],
            ]),
        ]);

        $tag = Tag::create(['name' => 'Newsletter']);

        $optedIn = Contact::create([
            'name' => 'Opted In User',
            'whatsapp_number' => '919111111111',
            'consent_status' => 'opted_in',
        ]);
        $optedIn->tags()->attach($tag->id);

        $pending = Contact::create([
            'name' => 'Pending User',
            'whatsapp_number' => '919222222222',
            'consent_status' => 'pending',
        ]);
        $pending->tags()->attach($tag->id);

        $optedOut = Contact::create([
            'name' => 'Opted Out User',
            'whatsapp_number' => '919333333333',
            'consent_status' => 'opted_out',
        ]);
        $optedOut->tags()->attach($tag->id);

        // Queue runs synchronously in phpunit.xml (QUEUE_CONNECTION=sync)
        $res = $this->actingAs($this->admin)
            ->postJson('/api/campaigns', [
                'name' => 'Spring Update',
                'message_body' => 'Hello {{name}}, here is our update!',
                'filter_tags' => [$tag->id],
                'rate_limit_per_minute' => 30,
                'start_immediately' => true,
            ])
            ->assertStatus(201);

        $campaign = Campaign::findOrFail($res->json('data.id'));
        $this->assertSame(1, $campaign->total_recipients);
        $this->assertSame(1, $campaign->sent_count);
        $this->assertSame('completed', $campaign->status);

        // Dashboard and Reports reflect real DB counts
        $this->actingAs($this->admin)
            ->getJson('/api/dashboard')
            ->assertOk()
            ->assertJsonPath('data.metrics.total_contacts', 3)
            ->assertJsonPath('data.metrics.opted_in_contacts', 1)
            ->assertJsonPath('data.campaign_stats.total_sent', 1);

        $this->actingAs($this->admin)
            ->getJson('/api/reports')
            ->assertOk()
            ->assertJsonPath('data.summary.outgoing_messages', 1);
    }
}

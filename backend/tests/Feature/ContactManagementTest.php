<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class ContactManagementTest extends TestCase
{
    use RefreshDatabase;

    protected User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create();
    }

    public function test_contact_crud_prevents_duplicates_and_tracks_consent(): void
    {
        $tag = Tag::create(['name' => 'VIP']);

        $res = $this->actingAs($this->admin)
            ->postJson('/api/contacts', [
                'name' => 'Bob Smith',
                'whatsapp_number' => '+91 98765-43210',
                'email' => 'bob@example.com',
                'company' => 'Acme',
                'consent_status' => 'opted_in',
                'consent_source' => 'website_form',
                'tag_ids' => [$tag->id],
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.whatsapp_number', '919876543210');

        $contactId = $res->json('data.id');

        // Duplicate normalized number rejected
        $this->actingAs($this->admin)
            ->postJson('/api/contacts', [
                'name' => 'Duplicate Bob',
                'whatsapp_number' => '919876543210',
            ])
            ->assertStatus(422);

        $this->assertDatabaseHas('contact_consents', [
            'contact_id' => $contactId,
            'status' => 'opted_in',
            'source' => 'website_form',
        ]);

        // Filter by tag
        $this->actingAs($this->admin)
            ->getJson('/api/contacts?tag_id='.$tag->id)
            ->assertOk()
            ->assertJsonCount(1, 'data.data');

        // Update and delete
        $this->actingAs($this->admin)
            ->putJson("/api/contacts/{$contactId}", ['company' => 'Acme Updated'])
            ->assertOk()
            ->assertJsonPath('data.company', 'Acme Updated');

        $this->actingAs($this->admin)
            ->deleteJson("/api/contacts/{$contactId}")
            ->assertOk();

        $this->assertSoftDeleted('contacts', ['id' => $contactId]);
    }

    public function test_csv_import_skips_duplicates_and_defaults_to_pending_consent(): void
    {
        Contact::create([
            'name' => 'Existing',
            'whatsapp_number' => '919900000001',
            'consent_status' => 'opted_in',
        ]);

        $csv = "name,whatsapp_number,email,company\n"
            ."Existing Dup,919900000001,dup@test.com,DupCo\n"
            ."Fresh Lead,919900000002,fresh@test.com,FreshCo\n";

        $file = UploadedFile::fake()->createWithContent('contacts.csv', $csv);

        $this->actingAs($this->admin)
            ->postJson('/api/contacts/import', ['file' => $file])
            ->assertOk()
            ->assertJsonPath('data.created', 1)
            ->assertJsonPath('data.skipped', 1);

        $fresh = Contact::where('whatsapp_number', '919900000002')->firstOrFail();
        $this->assertSame('pending', $fresh->consent_status);
    }
}

<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_unauthenticated_requests_to_protected_endpoints_are_rejected(): void
    {
        $this->getJson('/api/auth/me')->assertStatus(401);
        $this->getJson('/api/contacts')->assertStatus(401);
        $this->getJson('/api/dashboard')->assertStatus(401);
    }

    public function test_admin_can_login_fetch_profile_update_profile_and_logout(): void
    {
        $user = User::create([
            'name' => 'Admin User',
            'email' => 'admin@example.com',
            'password' => Hash::make('secret123'),
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'admin@example.com',
            'password' => 'wrong-pass',
        ])->assertStatus(422);

        $this->postJson('/api/auth/login', [
            'email' => 'admin@example.com',
            'password' => 'secret123',
        ])->assertOk()
            ->assertJsonPath('data.user.email', 'admin@example.com')
            ->assertJsonStructure(['data' => ['csrf_token']]);

        $this->getJson('/api/auth/csrf')
            ->assertOk()
            ->assertJsonStructure(['data' => ['csrf_token']]);

        $this->putJson('/api/settings', [
            'business_name' => 'Updated Business',
            'automation_enabled' => true,
        ])->assertOk()
            ->assertJsonPath('data.settings.business_name', 'Updated Business');

        $this->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('data.user.name', 'Admin User');

        $this->putJson('/api/auth/profile', [
            'name' => 'Updated Admin',
            'email' => 'admin@example.com',
        ])->assertOk()->assertJsonPath('data.user.name', 'Updated Admin');

        $this->postJson('/api/auth/logout')->assertOk();
        $this->getJson('/api/auth/me')->assertStatus(401);
    }

    public function test_password_reset_flow_works_locally(): void
    {
        User::create([
            'name' => 'Admin User',
            'email' => 'reset@example.com',
            'password' => Hash::make('oldpassword'),
        ]);

        $reqRes = $this->postJson('/api/auth/password-reset/request', [
            'email' => 'reset@example.com',
        ])->assertOk();

        $token = $reqRes->json('data.local_reset_token');
        $this->assertNotEmpty($token);

        $this->postJson('/api/auth/password-reset/confirm', [
            'email' => 'reset@example.com',
            'token' => $token,
            'password' => 'newpassword123',
            'password_confirmation' => 'newpassword123',
        ])->assertOk();

        $this->postJson('/api/auth/login', [
            'email' => 'reset@example.com',
            'password' => 'newpassword123',
        ])->assertOk();
    }
}

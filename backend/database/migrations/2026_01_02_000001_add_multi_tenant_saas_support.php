<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tenants', function (Blueprint $table) {
            $table->id();
            $table->string('name', 160);
            $table->string('slug', 100)->unique();
            $table->string('email', 160)->nullable();
            $table->string('status', 32)->default('active')->index();
            $table->string('api_key_prefix', 24);
            $table->string('api_key_hash', 64)->unique();
            $table->string('webhook_url', 500)->nullable();
            $table->text('webhook_secret')->nullable();
            $table->unsignedInteger('rate_limit_per_minute')->default(60);
            $table->timestamp('last_api_used_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('webhook_deliveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('event', 64)->index();
            $table->string('url', 500);
            $table->string('status', 32)->default('pending')->index();
            $table->unsignedSmallInteger('http_status')->nullable();
            $table->text('error_message')->nullable();
            $table->unsignedInteger('attempts')->default(1);
            $table->timestamps();
        });

        // Create Default Workspace (Tenant #1) so existing data remains intact
        $defaultPlainKey = 'wp_live_default_'.Str::random(32);
        DB::table('tenants')->insert([
            'id' => 1,
            'name' => 'Default Workspace',
            'slug' => 'default',
            'email' => 'admin@whatsapp.local',
            'status' => 'active',
            'api_key_prefix' => substr($defaultPlainKey, 0, 16),
            'api_key_hash' => hash('sha256', $defaultPlainKey),
            'rate_limit_per_minute' => 120,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // 1. whatsapp_connection
        Schema::table('whatsapp_connection', function (Blueprint $table) {
            $table->foreignId('tenant_id')->nullable()->after('id')->constrained('tenants')->cascadeOnDelete();
        });
        DB::table('whatsapp_connection')->whereNull('tenant_id')->update(['tenant_id' => 1]);
        Schema::table('whatsapp_connection', function (Blueprint $table) {
            $table->unique('tenant_id');
        });

        // 2. contacts
        Schema::table('contacts', function (Blueprint $table) {
            $table->foreignId('tenant_id')->default(1)->after('id')->constrained('tenants')->cascadeOnDelete();
            $table->dropUnique(['whatsapp_number']);
            $table->unique(['tenant_id', 'whatsapp_number']);
        });

        // 3. tags
        Schema::table('tags', function (Blueprint $table) {
            $table->foreignId('tenant_id')->default(1)->after('id')->constrained('tenants')->cascadeOnDelete();
            $table->dropUnique(['name']);
            $table->unique(['tenant_id', 'name']);
        });

        // 4. conversations
        Schema::table('conversations', function (Blueprint $table) {
            $table->foreignId('tenant_id')->default(1)->after('id')->constrained('tenants')->cascadeOnDelete();
            $table->dropUnique(['remote_jid']);
            $table->unique(['tenant_id', 'remote_jid']);
        });

        // 5. messages
        Schema::table('messages', function (Blueprint $table) {
            $table->foreignId('tenant_id')->default(1)->after('id')->constrained('tenants')->cascadeOnDelete();
            $table->dropUnique(['whatsapp_message_id']);
            $table->unique(['tenant_id', 'whatsapp_message_id']);
        });

        // 6. templates, automations, campaigns, ai_logs, audit_logs
        foreach ([
            'message_templates',
            'automation_rules',
            'automation_executions',
            'automation_logs',
            'campaigns',
            'ai_logs',
        ] as $tableName) {
            Schema::table($tableName, function (Blueprint $table) {
                $table->foreignId('tenant_id')->default(1)->after('id')->constrained('tenants')->cascadeOnDelete();
            });
        }

        Schema::table('audit_logs', function (Blueprint $table) {
            $table->foreignId('tenant_id')->nullable()->after('id')->constrained('tenants')->nullOnDelete();
        });

        // 7. application_settings
        Schema::table('application_settings', function (Blueprint $table) {
            $table->foreignId('tenant_id')->default(1)->after('id')->constrained('tenants')->cascadeOnDelete();
            $table->dropUnique(['key']);
            $table->unique(['tenant_id', 'key']);
        });
    }

    public function down(): void
    {
        Schema::table('application_settings', function (Blueprint $table) {
            $table->dropUnique(['tenant_id', 'key']);
            $table->unique('key');
            $table->dropConstrainedForeignId('tenant_id');
        });

        Schema::table('audit_logs', function (Blueprint $table) {
            $table->dropConstrainedForeignId('tenant_id');
        });

        foreach ([
            'ai_logs',
            'campaigns',
            'automation_logs',
            'automation_executions',
            'automation_rules',
            'message_templates',
        ] as $tableName) {
            Schema::table($tableName, function (Blueprint $table) {
                $table->dropConstrainedForeignId('tenant_id');
            });
        }

        Schema::table('messages', function (Blueprint $table) {
            $table->dropUnique(['tenant_id', 'whatsapp_message_id']);
            $table->unique('whatsapp_message_id');
            $table->dropConstrainedForeignId('tenant_id');
        });

        Schema::table('conversations', function (Blueprint $table) {
            $table->dropUnique(['tenant_id', 'remote_jid']);
            $table->unique('remote_jid');
            $table->dropConstrainedForeignId('tenant_id');
        });

        Schema::table('tags', function (Blueprint $table) {
            $table->dropUnique(['tenant_id', 'name']);
            $table->unique('name');
            $table->dropConstrainedForeignId('tenant_id');
        });

        Schema::table('contacts', function (Blueprint $table) {
            $table->dropUnique(['tenant_id', 'whatsapp_number']);
            $table->unique('whatsapp_number');
            $table->dropConstrainedForeignId('tenant_id');
        });

        Schema::table('whatsapp_connection', function (Blueprint $table) {
            $table->dropUnique(['tenant_id']);
            $table->dropConstrainedForeignId('tenant_id');
        });

        Schema::dropIfExists('webhook_deliveries');
        Schema::dropIfExists('tenants');
    }
};

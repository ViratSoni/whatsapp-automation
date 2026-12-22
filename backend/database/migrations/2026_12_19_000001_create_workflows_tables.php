<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('tenants', 'workflows_enabled')) {
            Schema::table('tenants', function (Blueprint $table) {
                $table->boolean('workflows_enabled')->default(false)->after('status');
            });
        }

        Schema::create('workflows', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('uuid', 64)->unique();
            $table->string('name', 160);
            $table->text('description')->nullable();
            $table->boolean('is_active')->default(false);
            $table->string('trigger_type', 48)->default('message_received');
            $table->json('graph_json');
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();
            $table->softDeletes();

            $table->index(['tenant_id', 'is_active', 'trigger_type'], 'workflows_tenant_active_trigger_idx');
        });

        Schema::create('workflow_executions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('workflow_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('conversation_id')->nullable()->constrained()->nullOnDelete();
            $table->string('status', 32)->default('running');
            $table->string('current_node_id', 64)->nullable();
            $table->unsignedInteger('steps_executed')->default(0);
            $table->json('context_json')->nullable();
            $table->text('error_message')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['tenant_id', 'contact_id', 'status'], 'wf_exec_tenant_contact_status_idx');
            $table->index(['tenant_id', 'workflow_id', 'created_at'], 'wf_exec_tenant_wf_created_idx');
        });

        Schema::create('workflow_execution_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('workflow_execution_id')->constrained()->cascadeOnDelete();
            $table->string('node_id', 64);
            $table->string('node_type', 64);
            $table->string('status', 24)->default('success');
            $table->json('input_json')->nullable();
            $table->json('output_json')->nullable();
            $table->text('error_message')->nullable();
            $table->unsignedInteger('duration_ms')->default(0);
            $table->timestamp('created_at')->useCurrent();

            $table->index(['workflow_execution_id', 'id'], 'wf_logs_exec_id_idx');
        });

        Schema::create('workflow_credentials', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('type', 32)->default('bearer');
            $table->text('encrypted_data');
            $table->timestamps();

            $table->index(['tenant_id', 'type'], 'wf_creds_tenant_type_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('workflow_credentials');
        Schema::dropIfExists('workflow_execution_logs');
        Schema::dropIfExists('workflow_executions');
        Schema::dropIfExists('workflows');

        if (Schema::hasColumn('tenants', 'workflows_enabled')) {
            Schema::table('tenants', function (Blueprint $table) {
                $table->dropColumn('workflows_enabled');
            });
        }
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('message_templates', function (Blueprint $table) {
            $table->id();
            $table->string('name', 128);
            $table->string('category', 64)->default('general')->index();
            $table->string('template_scope', 32)->default('local_reusable');
            $table->string('type', 24)->default('text');
            $table->longText('body');
            $table->string('media_path')->nullable();
            $table->string('media_type', 24)->nullable();
            $table->json('variables')->nullable();
            $table->boolean('is_active')->default(true)->index();
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('automation_rules', function (Blueprint $table) {
            $table->id();
            $table->string('name', 160);
            $table->text('description')->nullable();
            $table->string('trigger_type', 64)->index();
            $table->json('trigger_config')->nullable();
            $table->json('conditions')->nullable();
            $table->json('actions');
            $table->boolean('is_active')->default(true)->index();
            $table->integer('priority')->default(100);
            $table->boolean('stop_on_match')->default(false);
            $table->unsignedInteger('cooldown_seconds')->default(0);
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('automation_executions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('automation_rule_id')->constrained('automation_rules')->cascadeOnDelete();
            $table->foreignId('contact_id')->nullable()->constrained('contacts')->nullOnDelete();
            $table->foreignId('conversation_id')->nullable()->constrained('conversations')->nullOnDelete();
            $table->foreignId('message_id')->nullable()->constrained('messages')->nullOnDelete();
            $table->string('status', 32)->default('pending')->index();
            $table->json('trigger_payload')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->text('error_message')->nullable();
            $table->timestamps();

            $table->index(['automation_rule_id', 'conversation_id', 'created_at'], 'auto_exec_rule_conv_created_idx');
        });

        Schema::create('automation_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('automation_execution_id')->nullable()->constrained('automation_executions')->cascadeOnDelete();
            $table->foreignId('automation_rule_id')->nullable()->constrained('automation_rules')->cascadeOnDelete();
            $table->string('level', 16)->default('info')->index();
            $table->text('message');
            $table->json('context')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('automation_logs');
        Schema::dropIfExists('automation_executions');
        Schema::dropIfExists('automation_rules');
        Schema::dropIfExists('message_templates');
    }
};

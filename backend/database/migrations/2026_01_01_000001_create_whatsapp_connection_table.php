<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('whatsapp_connection', function (Blueprint $table) {
            $table->id();
            $table->string('account_key', 64)->unique()->default('default');
            $table->string('status', 32)->default('disconnected')->index();
            $table->string('phone_number', 32)->nullable();
            $table->string('display_name', 128)->nullable();
            $table->longText('qr_code')->nullable();
            $table->timestamp('qr_updated_at')->nullable();
            $table->timestamp('last_connected_at')->nullable();
            $table->timestamp('last_disconnected_at')->nullable();
            $table->text('last_error')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('whatsapp_connection');
    }
};

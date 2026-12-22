<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->string('whatsapp_number', 32)->nullable()->unique()->after('email');
        });

        // Backfill default workspace phone number if already connected
        $defaultConn = DB::table('whatsapp_connection')->where('tenant_id', 1)->first();
        if ($defaultConn && ! empty($defaultConn->phone_number)) {
            DB::table('tenants')->where('id', 1)->update([
                'whatsapp_number' => $defaultConn->phone_number,
            ]);
        }
    }

    public function down(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropUnique(['whatsapp_number']);
            $table->dropColumn('whatsapp_number');
        });
    }
};

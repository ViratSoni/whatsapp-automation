<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\WhatsappConnection;
use App\Services\WhatsAppGatewayService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WhatsAppConnectionController extends Controller
{
    public function __construct(
        protected WhatsAppGatewayService $gateway
    ) {}

    public function connect(Request $request): JsonResponse
    {
        $status = $this->gateway->connect();
        AuditLog::record('whatsapp.connect_requested', WhatsappConnection::class, null, ['status' => $status['status'] ?? null], $request);

        return response()->json([
            'success' => true,
            'data' => $status,
        ]);
    }

    public function status(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => $this->gateway->status(),
        ]);
    }

    public function disconnect(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'logout' => ['sometimes', 'boolean'],
        ]);

        $logout = (bool) ($validated['logout'] ?? false);
        $status = $this->gateway->disconnect($logout);

        AuditLog::record('whatsapp.disconnect_requested', WhatsappConnection::class, null, ['logout' => $logout], $request);

        return response()->json([
            'success' => true,
            'data' => $status,
        ]);
    }
}

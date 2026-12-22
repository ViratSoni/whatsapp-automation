<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\Tenant;
use App\Models\WhatsappConnection;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class WhatsAppGatewayService
{
    public function __construct(
        protected TenantContext $tenantContext
    ) {}

    protected function client(): PendingRequest
    {
        return Http::baseUrl(rtrim((string) config('whatsapp.service_url'), '/'))
            ->timeout((int) config('whatsapp.request_timeout', 15))
            ->acceptJson()
            ->withHeaders([
                'X-Internal-Token' => (string) config('whatsapp.internal_token'),
            ]);
    }

    protected function accountKey(?string $override = null): string
    {
        return $override ?: $this->tenantContext->accountKey();
    }

    public function connect(?string $accountKey = null): array
    {
        $key = $this->accountKey($accountKey);
        try {
            $response = $this->client()->post("/api/accounts/{$key}/connect");
            $data = $this->unwrap($response, 'Unable to connect to WhatsApp service.');
            $data['account_key'] = $data['account_key'] ?? $key;

            return $this->syncConnectionState($data);
        } catch (\Throwable $e) {
            return $this->markServiceUnavailable($e->getMessage(), $key);
        }
    }

    public function status(?string $accountKey = null): array
    {
        $key = $this->accountKey($accountKey);
        try {
            $response = $this->client()->get("/api/accounts/{$key}/status");
            $data = $this->unwrap($response, 'Unable to fetch WhatsApp connection status.');
            $data['account_key'] = $data['account_key'] ?? $key;

            return $this->syncConnectionState($data);
        } catch (\Throwable $e) {
            $conn = $this->resolveConnection($key);

            return [
                'account_key' => $conn->account_key,
                'status' => $conn->status === 'connected' ? 'connection_error' : $conn->status,
                'phone_number' => $conn->phone_number,
                'display_name' => $conn->display_name,
                'qr_code' => $conn->qr_code,
                'qr_updated_at' => $conn->qr_updated_at?->toIso8601String(),
                'last_connected_at' => $conn->last_connected_at?->toIso8601String(),
                'last_disconnected_at' => $conn->last_disconnected_at?->toIso8601String(),
                'last_error' => 'Node.js WhatsApp service unreachable: '.$e->getMessage(),
                'service_reachable' => false,
            ];
        }
    }

    public function disconnect(bool $logout = false, ?string $accountKey = null): array
    {
        $key = $this->accountKey($accountKey);
        try {
            $response = $this->client()->post("/api/accounts/{$key}/disconnect", [
                'logout' => $logout,
            ]);
            $data = $this->unwrap($response, 'Unable to disconnect WhatsApp.');
            $data['account_key'] = $data['account_key'] ?? $key;

            return $this->syncConnectionState($data);
        } catch (\Throwable $e) {
            return $this->markServiceUnavailable($e->getMessage(), $key);
        }
    }

    public function sendText(string $to, string $text, ?string $accountKey = null): array
    {
        $key = $this->accountKey($accountKey);
        $response = $this->client()->post("/api/accounts/{$key}/send-message", [
            'to' => $to,
            'text' => $text,
        ]);

        return $this->unwrap($response, 'Failed to send WhatsApp message.');
    }

    public function sendMedia(
        string $to,
        string $mediaPath,
        string $mediaType,
        ?string $mimetype = null,
        ?string $fileName = null,
        ?string $caption = null,
        ?string $accountKey = null
    ): array {
        $key = $this->accountKey($accountKey);
        $response = $this->client()->post("/api/accounts/{$key}/send-media", [
            'to' => $to,
            'media_path' => $mediaPath,
            'media_type' => $mediaType,
            'mimetype' => $mimetype,
            'file_name' => $fileName,
            'caption' => $caption,
        ]);

        return $this->unwrap($response, 'Failed to send WhatsApp media message.');
    }

    public function resolveConnection(string $accountKey): WhatsappConnection
    {
        $conn = WhatsappConnection::where('account_key', $accountKey)->first();
        if ($conn) {
            return $conn;
        }

        if (str_starts_with($accountKey, 'tenant_')) {
            $tenantId = (int) substr($accountKey, 7);
            if ($tenantId > 0 && Tenant::where('id', $tenantId)->exists()) {
                return WhatsappConnection::current($tenantId);
            }
        }

        return WhatsappConnection::current();
    }

    public function syncConnectionState(array $data): array
    {
        $accountKey = (string) ($data['account_key'] ?? $this->accountKey());
        $conn = $this->resolveConnection($accountKey);
        $status = $data['status'] ?? $conn->status;
        $connectedPhone = ! empty($data['phone_number'])
            ? Contact::normalizeNumber((string) $data['phone_number'])
            : null;

        // Enforce 1 WhatsApp number = 1 account when a device connects
        if ($status === 'connected' && $connectedPhone) {
            $tenant = $conn->tenant ?? Tenant::find($conn->tenant_id);
            $conflictError = $this->detectNumberConflict($tenant, $connectedPhone);

            if ($conflictError !== null) {
                $this->forceUnlinkSession($accountKey);
                $conn->update([
                    'status' => 'connection_error',
                    'phone_number' => null,
                    'display_name' => null,
                    'qr_code' => null,
                    'qr_updated_at' => null,
                    'last_error' => $conflictError,
                ]);
                $conn->refresh();

                return $this->formatConnectionResponse($conn);
            }

            if ($tenant && empty($tenant->whatsapp_number)) {
                $tenant->update(['whatsapp_number' => $connectedPhone]);
            }
        }

        $updates = [
            'status' => $status,
            'phone_number' => $connectedPhone ?? ($status === 'logged_out' ? null : $conn->phone_number),
            'display_name' => $data['display_name'] ?? ($status === 'logged_out' ? null : $conn->display_name),
            'qr_code' => $data['qr_code'] ?? null,
            'qr_updated_at' => ! empty($data['qr_code']) ? now() : null,
            'last_error' => $data['last_error'] ?? null,
        ];

        if ($status === 'connected' && $conn->status !== 'connected') {
            $updates['last_connected_at'] = now();
        }
        if (in_array($status, ['disconnected', 'logged_out', 'connection_error'], true) && $conn->status === 'connected') {
            $updates['last_disconnected_at'] = now();
        }

        $conn->update($updates);
        $conn->refresh();

        return $this->formatConnectionResponse($conn);
    }

    protected function detectNumberConflict(?Tenant $tenant, string $connectedPhone): ?string
    {
        if ($tenant && ! empty($tenant->whatsapp_number) && $tenant->whatsapp_number !== $connectedPhone) {
            return "Scanned WhatsApp number (+{$connectedPhone}) does not match this account's registered number (+{$tenant->whatsapp_number}).";
        }

        $tenantId = $tenant?->id;

        $otherTenant = Tenant::query()
            ->when($tenantId, fn ($q) => $q->where('id', '!=', $tenantId))
            ->where('whatsapp_number', $connectedPhone)
            ->exists();

        if ($otherTenant) {
            return "WhatsApp number (+{$connectedPhone}) is already assigned to another customer account. One number can only be connected to one account.";
        }

        $otherConn = WhatsappConnection::query()
            ->when($tenantId, fn ($q) => $q->where('tenant_id', '!=', $tenantId))
            ->where('phone_number', $connectedPhone)
            ->where('status', 'connected')
            ->exists();

        if ($otherConn) {
            return "WhatsApp number (+{$connectedPhone}) is already connected to another customer account. One number can only be connected to one account.";
        }

        return null;
    }

    protected function forceUnlinkSession(string $accountKey): void
    {
        try {
            $this->client()->post("/api/accounts/{$accountKey}/disconnect", ['logout' => true]);
        } catch (\Throwable) {
            // Best-effort unlink if Node service isn't reachable during unit tests
        }
    }

    protected function formatConnectionResponse(WhatsappConnection $conn): array
    {
        return [
            'account_key' => $conn->account_key,
            'status' => $conn->status,
            'phone_number' => $conn->phone_number,
            'display_name' => $conn->display_name,
            'qr_code' => $conn->qr_code,
            'qr_updated_at' => $conn->qr_updated_at?->toIso8601String(),
            'last_connected_at' => $conn->last_connected_at?->toIso8601String(),
            'last_disconnected_at' => $conn->last_disconnected_at?->toIso8601String(),
            'last_error' => $conn->last_error,
            'service_reachable' => true,
        ];
    }

    protected function markServiceUnavailable(string $message, string $accountKey): array
    {
        $conn = $this->resolveConnection($accountKey);
        $conn->update([
            'status' => 'connection_error',
            'last_error' => 'Node.js WhatsApp service unreachable: '.$message,
        ]);

        return [
            'account_key' => $conn->account_key,
            'status' => $conn->status,
            'phone_number' => $conn->phone_number,
            'display_name' => $conn->display_name,
            'qr_code' => null,
            'last_error' => $conn->last_error,
            'service_reachable' => false,
        ];
    }

    protected function unwrap($response, string $fallbackMessage): array
    {
        if (! $response->successful()) {
            $body = $response->json();
            $msg = is_array($body) ? ($body['message'] ?? $fallbackMessage) : $fallbackMessage;
            throw new RuntimeException($msg, $response->status());
        }

        $json = $response->json();

        return is_array($json) && array_key_exists('data', $json) && is_array($json['data'])
            ? $json['data']
            : (is_array($json) ? $json : []);
    }
}

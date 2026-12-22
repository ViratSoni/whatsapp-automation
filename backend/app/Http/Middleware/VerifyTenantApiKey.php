<?php

namespace App\Http\Middleware;

use App\Models\Tenant;
use App\Services\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpFoundation\Response;

class VerifyTenantApiKey
{
    public function __construct(
        protected TenantContext $tenantContext
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $plainKey = $request->bearerToken() ?: (string) $request->header('X-Api-Key', '');
        $plainKey = trim($plainKey);

        if ($plainKey === '') {
            return response()->json([
                'success' => false,
                'message' => 'Missing API key. Pass Authorization: Bearer <your_secret_key>.',
            ], 401);
        }

        $hash = hash('sha256', $plainKey);
        $tenant = Tenant::where('api_key_hash', $hash)->first();

        if (! $tenant) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid API key.',
            ], 401);
        }

        if ($tenant->status !== 'active') {
            return response()->json([
                'success' => false,
                'message' => 'This customer account is suspended.',
            ], 403);
        }

        $limiterKey = 'tenant-api:'.$tenant->id;
        $limit = max(1, (int) $tenant->rate_limit_per_minute);

        if (RateLimiter::tooManyAttempts($limiterKey, $limit)) {
            $retryAfter = RateLimiter::availableIn($limiterKey);

            return response()->json([
                'success' => false,
                'message' => 'Rate limit exceeded. Please retry later.',
                'retry_after' => $retryAfter,
            ], 429);
        }

        RateLimiter::hit($limiterKey, 60);

        if (! $tenant->last_api_used_at || $tenant->last_api_used_at->lt(now()->subMinute())) {
            $tenant->forceFill(['last_api_used_at' => now()])->saveQuietly();
        }

        $this->tenantContext->set($tenant);
        $request->attributes->set('tenant', $tenant);

        return $next($request);
    }
}

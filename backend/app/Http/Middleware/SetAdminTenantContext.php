<?php

namespace App\Http\Middleware;

use App\Models\Tenant;
use App\Services\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SetAdminTenantContext
{
    public function __construct(
        protected TenantContext $tenantContext
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $headerId = $request->header('X-Tenant-Id');
        $tenantId = is_numeric($headerId) ? (int) $headerId : 1;

        $tenant = Tenant::find($tenantId);
        if (! $tenant) {
            if ($headerId !== null) {
                return response()->json([
                    'success' => false,
                    'message' => 'Selected customer workspace not found.',
                ], 404);
            }
            $tenant = Tenant::orderBy('id')->first();
        }

        $this->tenantContext->set($tenant);

        return $next($request);
    }
}

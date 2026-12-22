<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class VerifyInternalWhatsAppToken
{
    public function handle(Request $request, Closure $next): Response
    {
        $expected = (string) config('whatsapp.internal_token', '');
        $provided = (string) $request->header('X-Internal-Token', '');

        if ($expected === '' || ! hash_equals($expected, $provided)) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthorized internal API request.',
            ], 401);
        }

        return $next($request);
    }
}

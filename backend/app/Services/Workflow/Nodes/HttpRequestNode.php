<?php

namespace App\Services\Workflow\Nodes;

use App\Models\WorkflowCredential;
use App\Models\WorkflowExecution;
use App\Services\Workflow\Contracts\WorkflowNodeInterface;
use App\Services\Workflow\NodeResult;
use App\Services\Workflow\SsrfGuard;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class HttpRequestNode implements WorkflowNodeInterface
{
    public function __construct(
        protected SsrfGuard $ssrfGuard
    ) {}

    public function execute(array $node, WorkflowExecution $execution, array $resolvedConfig): NodeResult
    {
        $url = trim((string) ($resolvedConfig['url'] ?? ''));
        $method = strtoupper((string) ($resolvedConfig['method'] ?? 'GET'));
        if (! in_array($method, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], true)) {
            throw new RuntimeException("Unsupported HTTP method: {$method}");
        }

        $this->ssrfGuard->assertSafeUrl($url);

        $headers = is_array($resolvedConfig['headers'] ?? null) ? $resolvedConfig['headers'] : [];
        $credentialId = $resolvedConfig['credential_id'] ?? null;

        if ($credentialId) {
            $credential = WorkflowCredential::find((int) $credentialId);
            if ($credential && is_array($credential->encrypted_data)) {
                $data = $credential->encrypted_data;
                if ($credential->type === 'bearer' && ! empty($data['token'])) {
                    $headers['Authorization'] = 'Bearer '.$data['token'];
                } elseif ($credential->type === 'api_key' && ! empty($data['key'])) {
                    $headerName = ! empty($data['header']) ? (string) $data['header'] : 'X-API-Key';
                    $headers[$headerName] = $data['key'];
                } elseif ($credential->type === 'basic' && ! empty($data['username'])) {
                    $headers['Authorization'] = 'Basic '.base64_encode($data['username'].':'.($data['password'] ?? ''));
                }
            }
        }

        $timeout = max(2, min(30, (int) ($resolvedConfig['timeout'] ?? 15)));
        $request = Http::timeout($timeout)->withHeaders($headers);

        $body = $resolvedConfig['body'] ?? null;
        $response = match ($method) {
            'GET' => $request->get($url),
            'DELETE' => $request->delete($url, is_array($body) ? $body : []),
            'POST' => $request->post($url, is_array($body) ? $body : []),
            'PUT' => $request->put($url, is_array($body) ? $body : []),
            'PATCH' => $request->patch($url, is_array($body) ? $body : []),
        };

        $decoded = $response->json();

        return new NodeResult(
            output: [
                'status' => $response->status(),
                'ok' => $response->successful(),
                'body' => is_array($decoded) ? $decoded : $response->body(),
            ]
        );
    }
}

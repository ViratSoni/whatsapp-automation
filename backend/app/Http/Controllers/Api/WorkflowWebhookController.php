<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Tenant;
use App\Models\Workflow;
use App\Services\MessageService;
use App\Services\TenantContext;
use App\Services\Workflow\WorkflowDispatcher;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WorkflowWebhookController extends Controller
{
    public function __construct(
        protected TenantContext $tenantContext,
        protected WorkflowDispatcher $dispatcher,
        protected MessageService $messageService
    ) {}

    public function trigger(Request $request, string $uuid): JsonResponse
    {
        $workflow = Workflow::withoutGlobalScope('tenant')
            ->where('uuid', $uuid)
            ->where('is_active', true)
            ->where('trigger_type', 'webhook')
            ->first();

        if (! $workflow) {
            return response()->json([
                'success' => false,
                'message' => 'Active webhook workflow not found.',
            ], 404);
        }

        $tenant = Tenant::find($workflow->tenant_id);
        if (! $tenant || ! $tenant->workflows_enabled) {
            return response()->json([
                'success' => false,
                'message' => 'Workflows are not enabled for this workspace.',
            ], 403);
        }

        $payload = $request->all();

        $execution = $this->tenantContext->runWithTenant($workflow->tenant_id, function () use ($workflow, $payload) {
            $contact = null;
            $conversation = null;

            $phone = trim((string) ($payload['phone'] ?? $payload['whatsapp_number'] ?? ''));
            if ($phone !== '') {
                [$contact, $conversation] = $this->messageService->findOrCreateContactAndConversation(
                    $phone,
                    isset($payload['name']) ? (string) $payload['name'] : null
                );
            }

            return $this->dispatcher->triggerWebhook($workflow, $payload, $contact, $conversation);
        });

        return response()->json([
            'success' => true,
            'data' => [
                'execution_id' => $execution->id,
                'status' => $execution->status,
            ],
        ], 202);
    }
}

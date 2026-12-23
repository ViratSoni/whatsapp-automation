<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ApplicationSetting;
use App\Models\Workflow;
use App\Models\WorkflowExecution;
use App\Services\TenantContext;
use App\Services\WhatsAppGatewayService;
use App\Services\Workflow\NodeRegistry;
use App\Services\Workflow\WorkflowDispatcher;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class WorkflowController extends Controller
{
    public function __construct(
        protected NodeRegistry $registry,
        protected WorkflowDispatcher $dispatcher,
        protected TenantContext $tenantContext,
        protected WhatsAppGatewayService $gateway
    ) {}

    public function index(): JsonResponse
    {
        $workflows = Workflow::withCount('executions')
            ->orderByDesc('updated_at')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $workflows,
        ]);
    }

    public function show(int $id): JsonResponse
    {
        $workflow = Workflow::withCount('executions')->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $workflow,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['sometimes', 'boolean'],
            'trigger_type' => ['sometimes', 'in:message_received,webhook,schedule,tag_added'],
            'graph_json' => ['required', 'array'],
            'graph_json.nodes' => ['required', 'array', 'min:1'],
            'graph_json.edges' => ['present', 'array'],
        ]);

        $this->validateGraphNodes($validated['graph_json']['nodes']);

        $workflow = Workflow::create([
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'is_active' => (bool) ($validated['is_active'] ?? false),
            'trigger_type' => $validated['trigger_type'] ?? 'message_received',
            'graph_json' => $validated['graph_json'],
            'version' => 1,
        ]);

        return response()->json([
            'success' => true,
            'data' => $workflow,
            'message' => 'Workflow created.',
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $workflow = Workflow::findOrFail($id);

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['sometimes', 'boolean'],
            'trigger_type' => ['sometimes', 'in:message_received,webhook,schedule,tag_added'],
            'graph_json' => ['sometimes', 'array'],
            'graph_json.nodes' => ['required_with:graph_json', 'array', 'min:1'],
            'graph_json.edges' => ['required_with:graph_json', 'array'],
        ]);

        if (isset($validated['graph_json']['nodes'])) {
            $this->validateGraphNodes($validated['graph_json']['nodes']);
            $validated['version'] = $workflow->version + 1;
        }

        $workflow->update($validated);

        return response()->json([
            'success' => true,
            'data' => $workflow->fresh(),
            'message' => 'Workflow saved.',
        ]);
    }

    public function toggle(int $id): JsonResponse
    {
        $workflow = Workflow::findOrFail($id);
        $workflow->update(['is_active' => ! $workflow->is_active]);

        return response()->json([
            'success' => true,
            'data' => $workflow->fresh(),
            'message' => $workflow->is_active ? 'Workflow activated.' : 'Workflow paused.',
        ]);
    }

    public function destroy(int $id): JsonResponse
    {
        $workflow = Workflow::findOrFail($id);
        $workflow->delete();

        return response()->json([
            'success' => true,
            'message' => 'Workflow deleted.',
        ]);
    }

    public function test(Request $request, int $id): JsonResponse
    {
        $workflow = Workflow::findOrFail($id);

        $validated = $request->validate([
            'text' => ['nullable', 'string', 'max:1000'],
            'payload' => ['nullable', 'array'],
        ]);

        $execution = $this->dispatcher->startExecution($workflow, [
            'trigger' => [
                'type' => $workflow->trigger_type,
                'text' => (string) ($validated['text'] ?? 'Test message'),
                'payload' => $validated['payload'] ?? [],
                'simulated' => true,
            ],
            'contact' => [
                'id' => 0,
                'name' => 'Test Contact',
                'phone' => '0000000000',
                'company' => 'Simulation',
            ],
            'variables' => [],
            'nodes' => [],
        ]);

        return response()->json([
            'success' => true,
            'data' => $execution->fresh('logs'),
            'message' => 'Workflow test execution triggered.',
        ]);
    }

    public function executions(int $id): JsonResponse
    {
        $workflow = Workflow::findOrFail($id);

        $executions = WorkflowExecution::with('contact:id,name,whatsapp_number')
            ->where('workflow_id', $workflow->id)
            ->orderByDesc('id')
            ->limit(50)
            ->get();

        return response()->json([
            'success' => true,
            'data' => $executions,
        ]);
    }

    public function executionLogs(int $executionId): JsonResponse
    {
        $execution = WorkflowExecution::with(['logs', 'contact:id,name,whatsapp_number'])
            ->findOrFail($executionId);

        return response()->json([
            'success' => true,
            'data' => $execution,
        ]);
    }

    public function diagnostics(): JsonResponse
    {
        $tenant = $this->tenantContext->get();
        $queueConnection = (string) config('queue.default', 'sync');

        $pendingJobs = 0;
        $oldestPendingSeconds = null;
        if ($queueConnection === 'database' && Schema::hasTable('jobs')) {
            $pendingJobs = DB::table('jobs')->count();
            $oldestCreatedAt = DB::table('jobs')->min('created_at');
            if ($oldestCreatedAt) {
                $oldestPendingSeconds = max(0, time() - (int) $oldestCreatedAt);
            }
        }

        $recentFailedJobs = [];
        if (Schema::hasTable('failed_jobs')) {
            $rows = DB::table('failed_jobs')
                ->where('payload', 'like', '%ExecuteWorkflowNodeJob%')
                ->orderByDesc('id')
                ->limit(5)
                ->get(['id', 'uuid', 'queue', 'exception', 'failed_at']);

            $recentFailedJobs = $rows->map(function ($row) {
                $firstLine = trim(strtok((string) $row->exception, "\n") ?: '');

                return [
                    'id' => $row->id,
                    'uuid' => $row->uuid,
                    'queue' => $row->queue,
                    'error' => Str::limit($firstLine !== '' ? $firstLine : (string) $row->exception, 300),
                    'failed_at' => (string) $row->failed_at,
                ];
            })->all();
        }

        $whatsappStatus = $this->gateway->status();

        $recentFailedExecutions = WorkflowExecution::with('workflow:id,name')
            ->where('status', 'failed')
            ->orderByDesc('id')
            ->limit(5)
            ->get(['id', 'workflow_id', 'status', 'current_node_id', 'error_message', 'created_at']);

        $stuckRunningCount = WorkflowExecution::where('status', 'running')
            ->where('created_at', '<', now()->subSeconds(30))
            ->count();

        return response()->json([
            'success' => true,
            'data' => [
                'tenant_id' => $tenant?->id,
                'tenant_name' => $tenant?->name,
                'workflows_enabled' => (bool) ($tenant?->workflows_enabled ?? false),
                'automation_enabled' => (bool) ApplicationSetting::getValue('automation_enabled', true),
                'whatsapp' => [
                    'status' => $whatsappStatus['status'] ?? 'disconnected',
                    'service_reachable' => (bool) ($whatsappStatus['service_reachable'] ?? true),
                    'phone_number' => $whatsappStatus['phone_number'] ?? null,
                    'last_error' => $whatsappStatus['last_error'] ?? null,
                ],
                'queue' => [
                    'connection' => $queueConnection,
                    'pending_jobs' => $pendingJobs,
                    'oldest_pending_seconds' => $oldestPendingSeconds,
                ],
                'stuck_running_count' => $stuckRunningCount,
                'recent_failed_executions' => $recentFailedExecutions,
                'recent_failed_jobs' => $recentFailedJobs,
            ],
        ]);
    }

    protected function validateGraphNodes(array $nodes): void
    {
        $supported = $this->registry->supportedTypes();
        foreach ($nodes as $node) {
            $type = (string) ($node['type'] ?? '');
            if (! in_array($type, $supported, true)) {
                abort(422, "Unsupported workflow node type: {$type}");
            }
        }
    }
}

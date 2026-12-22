<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\AutomationExecution;
use App\Models\AutomationLog;
use App\Models\AutomationRule;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AutomationController extends Controller
{
    public function index(): JsonResponse
    {
        $rules = AutomationRule::withCount('executions')
            ->orderBy('priority')
            ->orderByDesc('id')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $rules,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $this->validateRule($request);
        $rule = AutomationRule::create($validated);

        AuditLog::record('automation.created', AutomationRule::class, $rule->id, ['name' => $rule->name], $request);

        return response()->json([
            'success' => true,
            'data' => $rule,
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $rule = AutomationRule::findOrFail($id);
        $validated = $this->validateRule($request, true);
        $rule->update($validated);

        AuditLog::record('automation.updated', AutomationRule::class, $rule->id, [], $request);

        return response()->json([
            'success' => true,
            'data' => $rule->fresh(),
        ]);
    }

    public function toggle(Request $request, int $id): JsonResponse
    {
        $rule = AutomationRule::findOrFail($id);
        $rule->update(['is_active' => ! $rule->is_active]);

        AuditLog::record('automation.toggled', AutomationRule::class, $rule->id, ['is_active' => $rule->is_active], $request);

        return response()->json([
            'success' => true,
            'data' => $rule->fresh(),
        ]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $rule = AutomationRule::findOrFail($id);
        $rule->delete();

        AuditLog::record('automation.deleted', AutomationRule::class, $rule->id, [], $request);

        return response()->json([
            'success' => true,
            'message' => 'Automation rule deleted.',
        ]);
    }

    public function executions(Request $request): JsonResponse
    {
        $executions = AutomationExecution::with([
            'rule:id,name,trigger_type',
            'contact:id,name,whatsapp_number',
        ])
            ->orderByDesc('id')
            ->paginate((int) $request->query('per_page', 25));

        return response()->json([
            'success' => true,
            'data' => $executions,
        ]);
    }

    public function logs(Request $request): JsonResponse
    {
        $query = AutomationLog::with('rule:id,name');
        if ($level = $request->query('level')) {
            if ($level !== 'all') {
                $query->where('level', $level);
            }
        }

        return response()->json([
            'success' => true,
            'data' => $query->orderByDesc('id')->paginate((int) $request->query('per_page', 30)),
        ]);
    }

    protected function validateRule(Request $request, bool $isUpdate = false): array
    {
        $req = $isUpdate ? 'sometimes' : 'required';

        return $request->validate([
            'name' => [$req, 'string', 'max:160'],
            'description' => ['nullable', 'string', 'max:1000'],
            'trigger_type' => [$req, 'in:incoming_message,first_message,keyword_detected,new_contact,contact_tag,scheduled_time'],
            'trigger_config' => ['nullable', 'array'],
            'conditions' => ['nullable', 'array'],
            'conditions.*.type' => ['required_with:conditions', 'string', 'max:64'],
            'conditions.*.value' => ['nullable', 'string', 'max:255'],
            'conditions.*.start' => ['nullable', 'string', 'max:10'],
            'conditions.*.end' => ['nullable', 'string', 'max:10'],
            'actions' => [$req, 'array', 'min:1'],
            'actions.*.type' => ['required', 'in:send_text,send_template,add_tag,remove_tag,assign_conversation,wait_duration,notify_admin,trigger_ai'],
            'actions.*.text' => ['nullable', 'string', 'max:4096'],
            'actions.*.template_id' => ['nullable', 'integer'],
            'actions.*.tag_name' => ['nullable', 'string', 'max:64'],
            'actions.*.tag_id' => ['nullable', 'integer'],
            'actions.*.user_id' => ['nullable', 'integer'],
            'actions.*.seconds' => ['nullable', 'integer', 'min:1', 'max:86400'],
            'actions.*.message' => ['nullable', 'string', 'max:1000'],
            'actions.*.prompt' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['sometimes', 'boolean'],
            'priority' => ['sometimes', 'integer', 'min:1', 'max:1000'],
            'stop_on_match' => ['sometimes', 'boolean'],
            'cooldown_seconds' => ['sometimes', 'integer', 'min:0', 'max:86400'],
        ]);
    }
}

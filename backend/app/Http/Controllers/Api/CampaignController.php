<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Campaign;
use App\Services\CampaignService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CampaignController extends Controller
{
    public function __construct(
        protected CampaignService $campaignService
    ) {}

    public function index(): JsonResponse
    {
        $campaigns = Campaign::with(['template:id,name', 'creator:id,name'])
            ->orderByDesc('id')
            ->paginate(20);

        return response()->json([
            'success' => true,
            'data' => $campaigns,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'message_template_id' => ['nullable', 'integer', 'exists:message_templates,id'],
            'message_body' => ['required', 'string', 'max:4096'],
            'filter_tags' => ['nullable', 'array'],
            'filter_tags.*' => ['integer', 'exists:tags,id'],
            'contact_ids' => ['nullable', 'array'],
            'contact_ids.*' => ['integer', 'exists:contacts,id'],
            'rate_limit_per_minute' => ['sometimes', 'integer', 'min:1', 'max:60'],
            'scheduled_at' => ['nullable', 'date'],
            'start_immediately' => ['sometimes', 'boolean'],
        ]);

        $campaign = $this->campaignService->createCampaign($validated, $request->user()?->id);

        if ($campaign->total_recipients === 0) {
            return response()->json([
                'success' => false,
                'message' => 'No opted-in contacts matched your selection. Only contacts with opted-in consent can receive campaigns.',
            ], 422);
        }

        AuditLog::record('campaign.created', Campaign::class, $campaign->id, [
            'name' => $campaign->name,
            'total_recipients' => $campaign->total_recipients,
        ], $request);

        return response()->json([
            'success' => true,
            'data' => $campaign,
        ], 201);
    }

    public function show(int $id): JsonResponse
    {
        $campaign = Campaign::with([
            'template:id,name',
            'recipients.contact:id,name,whatsapp_number,consent_status',
        ])->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $campaign,
        ]);
    }

    public function start(Request $request, int $id): JsonResponse
    {
        $campaign = Campaign::findOrFail($id);
        $updated = $this->campaignService->start($campaign);
        AuditLog::record('campaign.started', Campaign::class, $campaign->id, [], $request);

        return response()->json(['success' => true, 'data' => $updated]);
    }

    public function pause(Request $request, int $id): JsonResponse
    {
        $campaign = Campaign::findOrFail($id);
        $updated = $this->campaignService->pause($campaign);
        AuditLog::record('campaign.paused', Campaign::class, $campaign->id, [], $request);

        return response()->json(['success' => true, 'data' => $updated]);
    }

    public function resume(Request $request, int $id): JsonResponse
    {
        $campaign = Campaign::findOrFail($id);
        $updated = $this->campaignService->resume($campaign);
        AuditLog::record('campaign.resumed', Campaign::class, $campaign->id, [], $request);

        return response()->json(['success' => true, 'data' => $updated]);
    }

    public function cancel(Request $request, int $id): JsonResponse
    {
        $campaign = Campaign::findOrFail($id);
        $updated = $this->campaignService->cancel($campaign);
        AuditLog::record('campaign.cancelled', Campaign::class, $campaign->id, [], $request);

        return response()->json(['success' => true, 'data' => $updated]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $campaign = Campaign::findOrFail($id);
        $campaign->delete();
        AuditLog::record('campaign.deleted', Campaign::class, $campaign->id, [], $request);

        return response()->json(['success' => true, 'message' => 'Campaign deleted.']);
    }
}

<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AutomationExecution;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReportController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $from = $request->query('from')
            ? Carbon::parse($request->query('from'))->startOfDay()
            : now()->subDays(13)->startOfDay();
        $to = $request->query('to')
            ? Carbon::parse($request->query('to'))->endOfDay()
            : now()->endOfDay();

        $incomingCount = Message::where('direction', 'incoming')
            ->whereBetween('sent_at', [$from, $to])
            ->count();

        $outgoingCount = Message::where('direction', 'outgoing')
            ->whereBetween('sent_at', [$from, $to])
            ->count();

        $failedCount = Message::where('status', 'failed')
            ->whereBetween('sent_at', [$from, $to])
            ->count();

        $dailyMessages = Message::query()
            ->selectRaw("DATE(COALESCE(sent_at, created_at)) as day")
            ->selectRaw("SUM(CASE WHEN direction = 'incoming' THEN 1 ELSE 0 END) as incoming")
            ->selectRaw("SUM(CASE WHEN direction = 'outgoing' THEN 1 ELSE 0 END) as outgoing")
            ->selectRaw("SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed")
            ->whereBetween('created_at', [$from, $to])
            ->groupBy('day')
            ->orderBy('day')
            ->get();

        $contactGrowth = Contact::query()
            ->selectRaw('DATE(created_at) as day, COUNT(*) as total')
            ->whereBetween('created_at', [$from, $to])
            ->groupBy('day')
            ->orderBy('day')
            ->get();

        $conversationVolume = Conversation::query()
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $automationStats = AutomationExecution::query()
            ->selectRaw('status, COUNT(*) as total')
            ->whereBetween('created_at', [$from, $to])
            ->groupBy('status')
            ->pluck('total', 'status');

        $campaignPerformance = Campaign::query()
            ->select('id', 'name', 'status', 'total_recipients', 'sent_count', 'delivered_count', 'read_count', 'failed_count', 'created_at')
            ->whereBetween('created_at', [$from, $to])
            ->orderByDesc('id')
            ->limit(15)
            ->get();

        $failedMessages = Message::with('contact:id,name,whatsapp_number')
            ->where('status', 'failed')
            ->whereBetween('created_at', [$from, $to])
            ->orderByDesc('id')
            ->limit(25)
            ->get();

        return response()->json([
            'success' => true,
            'data' => [
                'range' => [
                    'from' => $from->toDateString(),
                    'to' => $to->toDateString(),
                ],
                'summary' => [
                    'incoming_messages' => $incomingCount,
                    'outgoing_messages' => $outgoingCount,
                    'failed_messages' => $failedCount,
                    'new_contacts' => Contact::whereBetween('created_at', [$from, $to])->count(),
                    'active_conversations' => Conversation::where('status', 'open')->count(),
                    'automation_executions' => AutomationExecution::whereBetween('created_at', [$from, $to])->count(),
                ],
                'daily_messages' => $dailyMessages,
                'contact_growth' => $contactGrowth,
                'conversation_volume' => $conversationVolume,
                'automation_stats' => $automationStats,
                'campaign_performance' => $campaignPerformance,
                'failed_messages' => $failedMessages,
            ],
        ]);
    }
}

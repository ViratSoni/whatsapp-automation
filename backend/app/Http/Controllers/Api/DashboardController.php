<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AutomationRule;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use App\Services\WhatsAppGatewayService;
use Illuminate\Http\JsonResponse;

class DashboardController extends Controller
{
    public function __construct(
        protected WhatsAppGatewayService $gateway
    ) {}

    public function index(): JsonResponse
    {
        $whatsappStatus = $this->gateway->status();

        $totalContacts = Contact::count();
        $optedInContacts = Contact::where('consent_status', 'opted_in')->count();
        $totalIncoming = Message::where('direction', 'incoming')->count();
        $totalOutgoing = Message::where('direction', 'outgoing')->count();
        $totalConversations = Conversation::count();
        $unreadConversations = Conversation::where('unread_count', '>', 0)->count();
        $activeRules = AutomationRule::where('is_active', true)->count();

        $campaignStats = [
            'total_campaigns' => Campaign::count(),
            'running' => Campaign::where('status', 'running')->count(),
            'scheduled' => Campaign::where('status', 'scheduled')->count(),
            'completed' => Campaign::where('status', 'completed')->count(),
            'total_sent' => (int) Campaign::sum('sent_count'),
            'total_delivered' => (int) Campaign::sum('delivered_count'),
            'total_read' => (int) Campaign::sum('read_count'),
            'total_failed' => (int) Campaign::sum('failed_count'),
        ];

        $recentConversations = Conversation::with('contact:id,name,whatsapp_number')
            ->orderByDesc('last_message_at')
            ->limit(6)
            ->get();

        $recentMessages = Message::with(['contact:id,name,whatsapp_number'])
            ->orderByDesc('sent_at')
            ->orderByDesc('id')
            ->limit(10)
            ->get();

        return response()->json([
            'success' => true,
            'data' => [
                'whatsapp' => $whatsappStatus,
                'metrics' => [
                    'total_contacts' => $totalContacts,
                    'opted_in_contacts' => $optedInContacts,
                    'total_incoming_messages' => $totalIncoming,
                    'total_outgoing_messages' => $totalOutgoing,
                    'total_conversations' => $totalConversations,
                    'unread_conversations' => $unreadConversations,
                    'active_automation_rules' => $activeRules,
                ],
                'campaign_stats' => $campaignStats,
                'recent_conversations' => $recentConversations,
                'recent_messages' => $recentMessages,
            ],
        ]);
    }
}

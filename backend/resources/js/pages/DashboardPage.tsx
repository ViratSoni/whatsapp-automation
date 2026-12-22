import React, { useEffect, useState } from 'react';
import {
    ArrowDownLeft,
    ArrowUpRight,
    Megaphone,
    MessageSquare,
    RefreshCw,
    Users,
    Workflow,
} from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Button, Card, EmptyState, LoadingState, StatusBadge, useToast } from '@/components/ui';
import { NavRoute } from '@/components/AppShell';
import { Conversation, Message, WhatsAppConnectionStatus } from '@/types';

interface DashboardData {
    whatsapp: WhatsAppConnectionStatus;
    metrics: {
        total_contacts: number;
        opted_in_contacts: number;
        total_incoming_messages: number;
        total_outgoing_messages: number;
        total_conversations: number;
        unread_conversations: number;
        active_automation_rules: number;
    };
    campaign_stats: {
        total_campaigns: number;
        running: number;
        scheduled: number;
        completed: number;
        total_sent: number;
        total_delivered: number;
        total_read: number;
        total_failed: number;
    };
    recent_conversations: Conversation[];
    recent_messages: Array<Message & { contact?: { id: number; name: string | null; whatsapp_number: string } }>;
}

export function DashboardPage({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
    const toast = useToast();
    const [data, setData] = useState<DashboardData | null>(null);
    const [loading, setLoading] = useState(true);

    async function load() {
        setLoading(true);
        try {
            const res = await api.get('/dashboard');
            setData(res.data.data);
        } catch (err) {
            toast.push(getErrorMessage(err, 'Failed to load dashboard.'), 'error');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        load();
    }, []);

    if (loading && !data) {
        return <LoadingState label="Loading dashboard metrics..." />;
    }

    if (!data) return null;

    const kpis = [
        { label: 'Total Contacts', value: data.metrics.total_contacts, sub: `${data.metrics.opted_in_contacts} opted in`, icon: Users },
        { label: 'Incoming Messages', value: data.metrics.total_incoming_messages, sub: 'From customers', icon: ArrowDownLeft },
        { label: 'Outgoing Messages', value: data.metrics.total_outgoing_messages, sub: 'Sent & automated', icon: ArrowUpRight },
        { label: 'Conversations', value: data.metrics.total_conversations, sub: `${data.metrics.unread_conversations} unread`, icon: MessageSquare },
        { label: 'Active Automations', value: data.metrics.active_automation_rules, sub: 'Enabled rules', icon: Workflow },
        { label: 'Campaigns', value: data.campaign_stats.total_campaigns, sub: `${data.campaign_stats.running} running`, icon: Megaphone },
    ];

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-semibold text-slate-900">Overview</h2>
                    <p className="text-xs text-slate-500">Live activity aggregated directly from your MySQL database.</p>
                </div>
                <Button variant="secondary" size="sm" onClick={load} loading={loading}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                </Button>
            </div>

            {/* Connection Banner */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <StatusBadge status={data.whatsapp.status} />
                    <div>
                        <p className="text-sm font-medium text-slate-900">
                            {data.whatsapp.status === 'connected'
                                ? `Connected as ${data.whatsapp.display_name || '+' + data.whatsapp.phone_number}`
                                : 'WhatsApp account is not connected'}
                        </p>
                        {data.whatsapp.last_error && (
                            <p className="text-xs text-rose-600 mt-0.5">{data.whatsapp.last_error}</p>
                        )}
                    </div>
                </div>
                <Button size="sm" variant={data.whatsapp.status === 'connected' ? 'secondary' : 'primary'} onClick={() => onNavigate('connection')}>
                    {data.whatsapp.status === 'connected' ? 'Manage Connection' : 'Connect WhatsApp'}
                </Button>
            </div>

            {/* KPI Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {kpis.map((item) => {
                    const Icon = item.icon;
                    return (
                        <div key={item.label} className="rounded-xl border border-slate-200 bg-white p-5 flex items-start justify-between">
                            <div>
                                <p className="text-xs font-medium text-slate-500">{item.label}</p>
                                <p className="mt-1.5 text-2xl font-semibold text-slate-900">{item.value}</p>
                                <p className="mt-1 text-xs text-slate-400">{item.sub}</p>
                            </div>
                            <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-600">
                                <Icon className="h-5 w-5" />
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Campaign Stats Summary */}
            <Card
                title="Campaign Delivery Summary"
                subtitle="Aggregated statistics across all campaigns"
                actions={
                    <Button size="sm" variant="secondary" onClick={() => onNavigate('campaigns')}>
                        View Campaigns
                    </Button>
                }
            >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
                    <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Sent</p>
                        <p className="text-lg font-semibold text-slate-900 mt-0.5">{data.campaign_stats.total_sent}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Delivered</p>
                        <p className="text-lg font-semibold text-emerald-700 mt-0.5">{data.campaign_stats.total_delivered}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Read</p>
                        <p className="text-lg font-semibold text-sky-700 mt-0.5">{data.campaign_stats.total_read}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Failed</p>
                        <p className="text-lg font-semibold text-rose-600 mt-0.5">{data.campaign_stats.total_failed}</p>
                    </div>
                </div>
            </Card>

            {/* Recent Conversations & Recent Messages */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card
                    title="Recent Conversations"
                    actions={
                        <Button size="sm" variant="ghost" onClick={() => onNavigate('inbox')}>
                            Open Inbox
                        </Button>
                    }
                >
                    {data.recent_conversations.length === 0 ? (
                        <EmptyState
                            title="No conversations yet"
                            description="Connect WhatsApp and receive or send a message to start conversations."
                        />
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {data.recent_conversations.map((conv) => (
                                <div key={conv.id} className="py-3 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-medium text-slate-900 truncate">
                                            {conv.contact?.name || conv.contact?.whatsapp_number}
                                        </p>
                                        <p className="text-xs text-slate-500 truncate">{conv.last_message_preview || 'No messages yet'}</p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {conv.unread_count > 0 && (
                                            <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white">
                                                {conv.unread_count}
                                            </span>
                                        )}
                                        <StatusBadge status={conv.status} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>

                <Card title="Recent Message Activity">
                    {data.recent_messages.length === 0 ? (
                        <EmptyState
                            title="No message activity yet"
                            description="Messages sent and received through WhatsApp will appear here."
                        />
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {data.recent_messages.map((msg) => (
                                <div key={msg.id} className="py-2.5 flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className={`text-[11px] font-medium uppercase ${
                                                    msg.direction === 'incoming' ? 'text-sky-600' : 'text-emerald-600'
                                                }`}
                                            >
                                                {msg.direction}
                                            </span>
                                            <span className="text-xs font-medium text-slate-800 truncate">
                                                {msg.contact?.name || msg.contact?.whatsapp_number}
                                            </span>
                                        </div>
                                        <p className="text-xs text-slate-500 truncate mt-0.5">{msg.content || `[${msg.type}]`}</p>
                                    </div>
                                    <StatusBadge status={msg.status} />
                                </div>
                            ))}
                        </div>
                    )}
                </Card>
            </div>
        </div>
    );
}

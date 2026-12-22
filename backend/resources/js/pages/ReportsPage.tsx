import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Button, Card, Input, LoadingState, StatusBadge, useToast } from '@/components/ui';

export function ReportsPage() {
    const toast = useToast();
    const today = new Date().toISOString().slice(0, 10);
    const twoWeeksAgo = new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10);

    const [from, setFrom] = useState(twoWeeksAgo);
    const [to, setTo] = useState(today);
    const [data, setData] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    async function load() {
        setLoading(true);
        try {
            const res = await api.get('/reports', { params: { from, to } });
            setData(res.data.data);
        } catch (err) {
            toast.push(getErrorMessage(err, 'Failed to load reports.'), 'error');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        load();
    }, []);

    if (loading && !data) return <LoadingState label="Generating analytics..." />;
    if (!data) return null;

    const maxMsgBar = Math.max(
        1,
        ...(data.daily_messages || []).map((d: any) => Number(d.incoming || 0) + Number(d.outgoing || 0))
    );
    const maxContactBar = Math.max(1, ...(data.contact_growth || []).map((d: any) => Number(d.total || 0)));

    return (
        <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-end gap-3 justify-between">
                <div className="flex flex-wrap items-end gap-3">
                    <Input label="From Date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                    <Input label="To Date" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                    <Button size="sm" onClick={load} loading={loading}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        Apply Filter
                    </Button>
                </div>
                <span className="text-xs text-slate-400">
                    Range: {data.range.from} → {data.range.to}
                </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                    ['Incoming', data.summary.incoming_messages],
                    ['Outgoing', data.summary.outgoing_messages],
                    ['Failed', data.summary.failed_messages],
                    ['New Contacts', data.summary.new_contacts],
                    ['Open Chats', data.summary.active_conversations],
                    ['Automation Runs', data.summary.automation_executions],
                ].map(([label, val]) => (
                    <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4">
                        <p className="text-xs text-slate-500">{label}</p>
                        <p className="text-xl font-semibold text-slate-900 mt-1">{val}</p>
                    </div>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card title="Daily Messaging Activity" subtitle="Incoming vs Outgoing messages">
                    {(data.daily_messages || []).length === 0 ? (
                        <p className="text-xs text-slate-400 py-8 text-center">No message data in selected date range.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {data.daily_messages.map((d: any) => {
                                const incPct = Math.round((Number(d.incoming) / maxMsgBar) * 100);
                                const outPct = Math.round((Number(d.outgoing) / maxMsgBar) * 100);
                                return (
                                    <div key={d.day} className="space-y-1 text-xs">
                                        <div className="flex justify-between text-slate-600">
                                            <span>{d.day}</span>
                                            <span>
                                                {d.incoming} in · {d.outgoing} out · {d.failed} failed
                                            </span>
                                        </div>
                                        <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                                            <div className="bg-sky-500 h-full" style={{ width: `${incPct}%` }} />
                                            <div className="bg-emerald-600 h-full" style={{ width: `${outPct}%` }} />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </Card>

                <Card title="Contact Growth" subtitle="New contacts added per day">
                    {(data.contact_growth || []).length === 0 ? (
                        <p className="text-xs text-slate-400 py-8 text-center">No new contacts in selected date range.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {data.contact_growth.map((d: any) => {
                                const pct = Math.round((Number(d.total) / maxContactBar) * 100);
                                return (
                                    <div key={d.day} className="space-y-1 text-xs">
                                        <div className="flex justify-between text-slate-600">
                                            <span>{d.day}</span>
                                            <span>{d.total} contacts</span>
                                        </div>
                                        <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                                            <div className="bg-emerald-600 h-full" style={{ width: `${pct}%` }} />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card title="Conversation Volume">
                    <div className="grid grid-cols-3 gap-3 text-center">
                        {['open', 'resolved', 'archived'].map((st) => (
                            <div key={st} className="rounded-lg bg-slate-50 p-3">
                                <p className="text-xs text-slate-500 capitalize">{st}</p>
                                <p className="text-lg font-semibold text-slate-900 mt-0.5">{data.conversation_volume?.[st] ?? 0}</p>
                            </div>
                        ))}
                    </div>
                </Card>

                <Card title="Automation Execution Outcomes">
                    <div className="grid grid-cols-3 gap-3 text-center">
                        {['completed', 'waiting', 'failed'].map((st) => (
                            <div key={st} className="rounded-lg bg-slate-50 p-3">
                                <p className="text-xs text-slate-500 capitalize">{st}</p>
                                <p className="text-lg font-semibold text-slate-900 mt-0.5">{data.automation_stats?.[st] ?? 0}</p>
                            </div>
                        ))}
                    </div>
                </Card>
            </div>

            <Card title="Campaign Performance">
                {(data.campaign_performance || []).length === 0 ? (
                    <p className="text-xs text-slate-400">No campaigns in selected range.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead>
                                <tr className="border-b border-slate-200 text-slate-500">
                                    <th className="py-2 pr-3">Campaign</th>
                                    <th className="py-2 pr-3">Status</th>
                                    <th className="py-2 pr-3">Recipients</th>
                                    <th className="py-2 pr-3">Sent</th>
                                    <th className="py-2 pr-3">Delivered</th>
                                    <th className="py-2 pr-3">Read</th>
                                    <th className="py-2">Failed</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {data.campaign_performance.map((c: any) => (
                                    <tr key={c.id}>
                                        <td className="py-2.5 pr-3 font-medium text-slate-900">{c.name}</td>
                                        <td className="py-2.5 pr-3">
                                            <StatusBadge status={c.status} />
                                        </td>
                                        <td className="py-2.5 pr-3">{c.total_recipients}</td>
                                        <td className="py-2.5 pr-3">{c.sent_count}</td>
                                        <td className="py-2.5 pr-3">{c.delivered_count}</td>
                                        <td className="py-2.5 pr-3">{c.read_count}</td>
                                        <td className="py-2.5 text-rose-600">{c.failed_count}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            <Card title="Failed Messages">
                {(data.failed_messages || []).length === 0 ? (
                    <p className="text-xs text-slate-400">No failed messages in selected range.</p>
                ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                        {data.failed_messages.map((m: any) => (
                            <div key={m.id} className="py-2.5 flex justify-between gap-4">
                                <div>
                                    <span className="font-medium text-slate-900">{m.contact?.name || m.contact?.whatsapp_number}</span>
                                    <p className="text-slate-500 truncate">{m.content}</p>
                                    <p className="text-rose-600">{m.error_message || 'Delivery error'}</p>
                                </div>
                                <span className="text-slate-400 shrink-0">{new Date(m.created_at).toLocaleString()}</span>
                            </div>
                        ))}
                    </div>
                )}
            </Card>
        </div>
    );
}

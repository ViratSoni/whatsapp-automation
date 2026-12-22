import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Button, Card, Input, LoadingState, StatusBadge, Textarea, useToast } from '@/components/ui';

export function SettingsPage() {
    const toast = useToast();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [form, setForm] = useState({
        business_name: '',
        business_phone: '',
        business_email: '',
        business_hours: '',
        business_address: '',
        opt_out_keywords_text: 'STOP, UNSUBSCRIBE, OPTOUT, CANCEL',
        automation_enabled: true,
        default_campaign_rate_limit: 20,
        notify_on_human_handover: true,
        notify_on_disconnect: true,
    });
    const [apiInfo, setApiInfo] = useState<any>({});
    const [auditLogs, setAuditLogs] = useState<any[]>([]);

    async function load() {
        setLoading(true);
        try {
            const res = await api.get('/settings');
            const s = res.data.data.settings || {};
            setForm({
                business_name: s.business_name || '',
                business_phone: s.business_phone || '',
                business_email: s.business_email || '',
                business_hours: s.business_hours || '',
                business_address: s.business_address || '',
                opt_out_keywords_text: Array.isArray(s.opt_out_keywords) ? s.opt_out_keywords.join(', ') : 'STOP, UNSUBSCRIBE',
                automation_enabled: Boolean(s.automation_enabled ?? true),
                default_campaign_rate_limit: Number(s.default_campaign_rate_limit ?? 20),
                notify_on_human_handover: Boolean(s.notify_on_human_handover ?? true),
                notify_on_disconnect: Boolean(s.notify_on_disconnect ?? true),
            });
            setApiInfo(res.data.data.api_info || {});
            setAuditLogs(res.data.data.audit_logs || []);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        load();
    }, []);

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        try {
            await api.put('/settings', {
                business_name: form.business_name,
                business_phone: form.business_phone,
                business_email: form.business_email,
                business_hours: form.business_hours,
                business_address: form.business_address,
                opt_out_keywords: form.opt_out_keywords_text
                    .split(',')
                    .map((k) => k.trim().toUpperCase())
                    .filter(Boolean),
                automation_enabled: form.automation_enabled,
                default_campaign_rate_limit: Number(form.default_campaign_rate_limit),
                notify_on_human_handover: form.notify_on_human_handover,
                notify_on_disconnect: form.notify_on_disconnect,
            });
            toast.push('Settings saved.', 'success');
            load();
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    if (loading) return <LoadingState label="Loading settings..." />;

    return (
        <div className="space-y-6 max-w-5xl">
            <form onSubmit={handleSave} className="space-y-6">
                <Card
                    title="Business Profile & Operational Settings"
                    subtitle="Configure your business details, opt-out keywords, automation defaults, and notifications"
                    actions={
                        <Button type="submit" loading={saving}>
                            Save Settings
                        </Button>
                    }
                >
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <Input
                                label="Business Name"
                                required
                                value={form.business_name}
                                onChange={(e) => setForm({ ...form, business_name: e.target.value })}
                            />
                            <Input
                                label="Business Phone"
                                value={form.business_phone}
                                onChange={(e) => setForm({ ...form, business_phone: e.target.value })}
                            />
                            <Input
                                label="Business Email"
                                type="email"
                                value={form.business_email}
                                onChange={(e) => setForm({ ...form, business_email: e.target.value })}
                            />
                            <Input
                                label="Working Hours"
                                value={form.business_hours}
                                onChange={(e) => setForm({ ...form, business_hours: e.target.value })}
                            />
                        </div>
                        <Textarea
                            label="Business Address"
                            rows={2}
                            value={form.business_address}
                            onChange={(e) => setForm({ ...form, business_address: e.target.value })}
                        />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 pt-4">
                            <Input
                                label="Global Opt-Out Keywords (comma-separated)"
                                value={form.opt_out_keywords_text}
                                onChange={(e) => setForm({ ...form, opt_out_keywords_text: e.target.value })}
                            />
                            <Input
                                label="Default Campaign Rate Limit (msgs/min)"
                                type="number"
                                min={1}
                                max={60}
                                value={form.default_campaign_rate_limit}
                                onChange={(e) => setForm({ ...form, default_campaign_rate_limit: Number(e.target.value) })}
                            />
                        </div>

                        <div className="space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-700">
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={form.automation_enabled}
                                    onChange={(e) => setForm({ ...form, automation_enabled: e.target.checked })}
                                    className="rounded border-slate-300 text-emerald-600"
                                />
                                Global Automation Engine Enabled
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={form.notify_on_human_handover}
                                    onChange={(e) => setForm({ ...form, notify_on_human_handover: e.target.checked })}
                                    className="rounded border-slate-300 text-emerald-600"
                                />
                                Notify admin on human handover requests
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={form.notify_on_disconnect}
                                    onChange={(e) => setForm({ ...form, notify_on_disconnect: e.target.checked })}
                                    className="rounded border-slate-300 text-emerald-600"
                                />
                                Notify on WhatsApp connection drop
                            </label>
                        </div>
                    </div>
                </Card>
            </form>

            <Card title="Internal API & Security Status" subtitle="Secrets and tokens remain strictly on the backend and are never sent to the browser">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                    <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-slate-500">Node.js Baileys Endpoint</p>
                        <p className="font-mono text-slate-800 mt-1">{apiInfo.whatsapp_service_url}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-slate-500">Internal Auth Token</p>
                        <div className="mt-1">
                            <StatusBadge
                                status={apiInfo.internal_token_configured ? 'connected' : 'failed'}
                                label={apiInfo.internal_token_configured ? 'Configured (Hidden)' : 'Missing'}
                            />
                        </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-slate-500">AI API Key</p>
                        <div className="mt-1">
                            <StatusBadge
                                status={apiInfo.ai_key_configured ? 'connected' : 'disconnected'}
                                label={apiInfo.ai_key_configured ? 'Encrypted / Configured' : 'Not Configured'}
                            />
                        </div>
                    </div>
                </div>
            </Card>

            <Card title="Security Audit Logs" subtitle="Recent administrative and system actions">
                {auditLogs.length === 0 ? (
                    <p className="text-xs text-slate-400">No audit records yet.</p>
                ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                        {auditLogs.map((log) => (
                            <div key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2">
                                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                    <span className="font-mono font-medium text-slate-800">{log.action}</span>
                                    <span className="text-slate-500">by {log.user?.email || 'System'}</span>
                                </div>
                                <span className="text-slate-400">{new Date(log.created_at).toLocaleString()}</span>
                            </div>
                        ))}
                    </div>
                )}
            </Card>
        </div>
    );
}

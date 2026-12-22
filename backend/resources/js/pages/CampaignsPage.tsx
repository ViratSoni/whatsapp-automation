import React, { useEffect, useState } from 'react';
import { Eye, Megaphone, Pause, Play, Plus, ShieldAlert, Trash2, XCircle } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import {
    Button,
    Card,
    ConfirmDialog,
    EmptyState,
    Input,
    LoadingState,
    Modal,
    Select,
    StatusBadge,
    Textarea,
    useToast,
} from '@/components/ui';
import { Campaign, MessageTemplate, Tag } from '@/types';

export function CampaignsPage() {
    const toast = useToast();
    const [campaigns, setCampaigns] = useState<Campaign[]>([]);
    const [tags, setTags] = useState<Tag[]>([]);
    const [templates, setTemplates] = useState<MessageTemplate[]>([]);
    const [loading, setLoading] = useState(true);

    const [createOpen, setCreateOpen] = useState(false);
    const [detailCampaign, setDetailCampaign] = useState<Campaign | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
    const [saving, setSaving] = useState(false);

    const [form, setForm] = useState({
        name: '',
        message_template_id: '',
        message_body: '',
        filter_tags: [] as number[],
        rate_limit_per_minute: 20,
        scheduled_at: '',
        start_immediately: true,
    });

    async function load() {
        setLoading(true);
        try {
            const [cRes, tRes, tplRes] = await Promise.all([api.get('/campaigns'), api.get('/tags'), api.get('/templates')]);
            setCampaigns(cRes.data.data.data || []);
            setTags(tRes.data.data || []);
            setTemplates(tplRes.data.data || []);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        load();
    }, []);

    async function openDetail(id: number) {
        try {
            const res = await api.get(`/campaigns/${id}`);
            setDetailCampaign(res.data.data);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    async function handleCreate(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        try {
            await api.post('/campaigns', {
                name: form.name,
                message_template_id: form.message_template_id ? Number(form.message_template_id) : null,
                message_body: form.message_body,
                filter_tags: form.filter_tags.length ? form.filter_tags : null,
                rate_limit_per_minute: Number(form.rate_limit_per_minute),
                scheduled_at: form.scheduled_at || null,
                start_immediately: form.scheduled_at ? false : form.start_immediately,
            });
            toast.push('Campaign created and queued.', 'success');
            setCreateOpen(false);
            load();
        } catch (err) {
            toast.push(getErrorMessage(err, 'Failed to create campaign.'), 'error');
        } finally {
            setSaving(false);
        }
    }

    async function campaignAction(id: number, action: 'start' | 'pause' | 'resume' | 'cancel') {
        try {
            await api.post(`/campaigns/${id}/${action}`);
            toast.push(`Campaign ${action}ed.`, 'success');
            load();
            if (detailCampaign?.id === id) openDetail(id);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    async function handleDelete() {
        if (!deleteTarget) return;
        setSaving(true);
        try {
            await api.delete(`/campaigns/${deleteTarget.id}`);
            setDeleteTarget(null);
            toast.push('Campaign deleted.', 'success');
            load();
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="space-y-5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-900">
                <ShieldAlert className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                    <strong>Consent & Rate-Limit Protection:</strong> Campaigns automatically include only contacts with{' '}
                    <strong>opted_in</strong> consent status, respect global STOP opt-outs, and process messages through Laravel Queues
                    at your configured rate limit per minute.
                </div>
            </div>

            <Card
                title="Campaigns"
                subtitle="Schedule and monitor rate-limited WhatsApp campaigns"
                actions={
                    <Button
                        size="sm"
                        onClick={() => {
                            setForm({
                                name: '',
                                message_template_id: '',
                                message_body: '',
                                filter_tags: [],
                                rate_limit_per_minute: 20,
                                scheduled_at: '',
                                start_immediately: true,
                            });
                            setCreateOpen(true);
                        }}
                    >
                        <Plus className="h-3.5 w-3.5" />
                        New Campaign
                    </Button>
                }
            >
                {loading ? (
                    <LoadingState label="Loading campaigns..." />
                ) : campaigns.length === 0 ? (
                    <EmptyState
                        icon={<Megaphone className="h-6 w-6" />}
                        title="No campaigns yet"
                        description="Create a targeted campaign for opted-in contacts with queued rate-limited delivery."
                        action={<Button onClick={() => setCreateOpen(true)}>Create Campaign</Button>}
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                                    <th className="py-2.5 pr-3">Campaign</th>
                                    <th className="py-2.5 pr-3">Status</th>
                                    <th className="py-2.5 pr-3">Recipients</th>
                                    <th className="py-2.5 pr-3">Queued</th>
                                    <th className="py-2.5 pr-3">Sent</th>
                                    <th className="py-2.5 pr-3">Delivered</th>
                                    <th className="py-2.5 pr-3">Read</th>
                                    <th className="py-2.5 pr-3">Failed</th>
                                    <th className="py-2.5 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {campaigns.map((c) => (
                                    <tr key={c.id} className="hover:bg-slate-50/70">
                                        <td className="py-3 pr-3">
                                            <p className="font-semibold text-slate-900">{c.name}</p>
                                            <p className="text-slate-400">Rate: {c.rate_limit_per_minute}/min</p>
                                        </td>
                                        <td className="py-3 pr-3">
                                            <StatusBadge status={c.status} />
                                        </td>
                                        <td className="py-3 pr-3 font-medium">{c.total_recipients}</td>
                                        <td className="py-3 pr-3">{c.queued_count}</td>
                                        <td className="py-3 pr-3 text-emerald-700 font-medium">{c.sent_count}</td>
                                        <td className="py-3 pr-3 text-emerald-700">{c.delivered_count}</td>
                                        <td className="py-3 pr-3 text-sky-700">{c.read_count}</td>
                                        <td className="py-3 pr-3 text-rose-600">{c.failed_count}</td>
                                        <td className="py-3 text-right">
                                            <div className="inline-flex items-center gap-1">
                                                <Button size="sm" variant="ghost" onClick={() => openDetail(c.id)} title="View Details">
                                                    <Eye className="h-3.5 w-3.5" />
                                                </Button>
                                                {c.status === 'draft' && (
                                                    <Button size="sm" variant="ghost" onClick={() => campaignAction(c.id, 'start')} title="Start">
                                                        <Play className="h-3.5 w-3.5 text-emerald-600" />
                                                    </Button>
                                                )}
                                                {c.status === 'running' && (
                                                    <Button size="sm" variant="ghost" onClick={() => campaignAction(c.id, 'pause')} title="Pause">
                                                        <Pause className="h-3.5 w-3.5 text-amber-600" />
                                                    </Button>
                                                )}
                                                {c.status === 'paused' && (
                                                    <Button size="sm" variant="ghost" onClick={() => campaignAction(c.id, 'resume')} title="Resume">
                                                        <Play className="h-3.5 w-3.5 text-emerald-600" />
                                                    </Button>
                                                )}
                                                {['running', 'paused', 'scheduled'].includes(c.status) && (
                                                    <Button size="sm" variant="ghost" onClick={() => campaignAction(c.id, 'cancel')} title="Cancel">
                                                        <XCircle className="h-3.5 w-3.5 text-rose-500" />
                                                    </Button>
                                                )}
                                                <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(c)} title="Delete">
                                                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Campaign" maxWidth="max-w-xl">
                <form onSubmit={handleCreate} className="space-y-4">
                    <Input label="Campaign Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    <Select
                        label="Load from Saved Template (optional)"
                        value={form.message_template_id}
                        onChange={(e) => {
                            const id = e.target.value;
                            const tpl = templates.find((t) => String(t.id) === id);
                            setForm({
                                ...form,
                                message_template_id: id,
                                message_body: tpl ? tpl.body : form.message_body,
                            });
                        }}
                    >
                        <option value="">Write custom message</option>
                        {templates.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.name}
                            </option>
                        ))}
                    </Select>
                    <Textarea
                        label="Message Body (supports {{name}}, {{company}}, {{phone}})"
                        rows={4}
                        required
                        value={form.message_body}
                        onChange={(e) => setForm({ ...form, message_body: e.target.value })}
                    />

                    <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">
                            Filter Opted-In Contacts by Tags (leave empty for all opted-in contacts)
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                            {tags.map((t) => {
                                const selected = form.filter_tags.includes(t.id);
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() =>
                                            setForm({
                                                ...form,
                                                filter_tags: selected
                                                    ? form.filter_tags.filter((id) => id !== t.id)
                                                    : [...form.filter_tags, t.id],
                                            })
                                        }
                                        className={`rounded-full px-2.5 py-0.5 text-xs border cursor-pointer ${
                                            selected
                                                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                                : 'bg-slate-50 border-slate-200 text-slate-600'
                                        }`}
                                    >
                                        {t.name}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                            label="Rate Limit (msgs / min)"
                            type="number"
                            min={1}
                            max={60}
                            value={form.rate_limit_per_minute}
                            onChange={(e) => setForm({ ...form, rate_limit_per_minute: Number(e.target.value) })}
                        />
                        <Input
                            label="Schedule For (optional)"
                            type="datetime-local"
                            value={form.scheduled_at}
                            onChange={(e) => setForm({ ...form, scheduled_at: e.target.value })}
                        />
                    </div>

                    {!form.scheduled_at && (
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={form.start_immediately}
                                onChange={(e) => setForm({ ...form, start_immediately: e.target.checked })}
                                className="rounded border-slate-300 text-emerald-600"
                            />
                            Start dispatching immediately via queue
                        </label>
                    )}

                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={saving}>
                            Create Campaign
                        </Button>
                    </div>
                </form>
            </Modal>

            <Modal open={Boolean(detailCampaign)} onClose={() => setDetailCampaign(null)} title="Campaign Delivery Details" maxWidth="max-w-2xl">
                {detailCampaign && (
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <h4 className="font-semibold text-slate-900">{detailCampaign.name}</h4>
                                <p className="text-xs text-slate-500">Total recipients: {detailCampaign.total_recipients}</p>
                            </div>
                            <StatusBadge status={detailCampaign.status} />
                        </div>
                        <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 whitespace-pre-wrap">
                            {detailCampaign.message_body}
                        </div>
                        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
                            {(detailCampaign.recipients || []).map((r) => (
                                <div key={r.id} className="py-2 flex items-center justify-between gap-2">
                                    <div>
                                        <span className="font-medium text-slate-800">{r.contact?.name || r.contact?.whatsapp_number}</span>
                                        <span className="text-slate-400 font-mono ml-2">+{r.contact?.whatsapp_number}</span>
                                        {r.last_error && <p className="text-rose-600 mt-0.5">{r.last_error}</p>}
                                    </div>
                                    <StatusBadge status={r.status} />
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </Modal>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDelete}
                title="Delete Campaign?"
                message={`Delete campaign "${deleteTarget?.name}"?`}
                confirmText="Delete"
                loading={saving}
            />
        </div>
    );
}

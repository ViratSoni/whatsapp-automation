import React, { useEffect, useState } from 'react';
import { Pencil, Play, Plus, Power, Trash2, Workflow } from 'lucide-react';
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
import { AutomationAction, AutomationCondition, AutomationRule, MessageTemplate } from '@/types';

const TRIGGER_LABELS: Record<string, string> = {
    incoming_message: 'Incoming Message',
    first_message: 'First Message from Contact',
    keyword_detected: 'Keyword Detected',
    new_contact: 'New Contact',
    contact_tag: 'Specific Contact Tag',
    scheduled_time: 'Scheduled Time (Daily HH:MM)',
};

export function AutomationsPage() {
    const toast = useToast();
    const [tab, setTab] = useState<'rules' | 'executions' | 'logs'>('rules');
    const [rules, setRules] = useState<AutomationRule[]>([]);
    const [templates, setTemplates] = useState<MessageTemplate[]>([]);
    const [executions, setExecutions] = useState<any[]>([]);
    const [logs, setLogs] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState<AutomationRule | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<AutomationRule | null>(null);
    const [saving, setSaving] = useState(false);

    const [form, setForm] = useState({
        name: '',
        description: '',
        trigger_type: 'keyword_detected' as AutomationRule['trigger_type'],
        trigger_keywords: 'PRICE',
        trigger_tag: '',
        trigger_time: '09:00',
        conditions: [] as AutomationCondition[],
        actions: [{ type: 'send_text', text: 'Thank you for your interest! Which service would you like pricing for?' }] as AutomationAction[],
        priority: 100,
        cooldown_seconds: 60,
        stop_on_match: true,
        is_active: true,
    });

    async function loadRules() {
        setLoading(true);
        try {
            const [rRes, tRes] = await Promise.all([api.get('/automations'), api.get('/templates')]);
            setRules(rRes.data.data || []);
            setTemplates(tRes.data.data || []);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setLoading(false);
        }
    }

    async function loadHistory() {
        try {
            const [eRes, lRes] = await Promise.all([api.get('/automations/executions'), api.get('/automations/logs')]);
            setExecutions(eRes.data.data.data || []);
            setLogs(lRes.data.data.data || []);
        } catch {}
    }

    useEffect(() => {
        loadRules();
        loadHistory();
    }, []);

    function openCreate() {
        setEditing(null);
        setForm({
            name: '',
            description: '',
            trigger_type: 'keyword_detected',
            trigger_keywords: 'PRICE',
            trigger_tag: '',
            trigger_time: '09:00',
            conditions: [],
            actions: [{ type: 'send_text', text: 'Thank you for your interest. Please let us know which service you are interested in.' }],
            priority: 100,
            cooldown_seconds: 60,
            stop_on_match: true,
            is_active: true,
        });
        setModalOpen(true);
    }

    function openEdit(r: AutomationRule) {
        setEditing(r);
        setForm({
            name: r.name,
            description: r.description || '',
            trigger_type: r.trigger_type,
            trigger_keywords: Array.isArray(r.trigger_config?.keywords)
                ? r.trigger_config?.keywords.join(', ')
                : r.trigger_config?.keywords || '',
            trigger_tag: r.trigger_config?.tag_name || '',
            trigger_time: r.trigger_config?.time || '09:00',
            conditions: r.conditions || [],
            actions: r.actions?.length ? r.actions : [{ type: 'send_text', text: '' }],
            priority: r.priority,
            cooldown_seconds: r.cooldown_seconds,
            stop_on_match: r.stop_on_match,
            is_active: r.is_active,
        });
        setModalOpen(true);
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        const triggerConfig: Record<string, any> = {};
        if (form.trigger_type === 'keyword_detected') {
            triggerConfig.keywords = form.trigger_keywords
                .split(',')
                .map((k) => k.trim())
                .filter(Boolean);
        } else if (form.trigger_type === 'contact_tag') {
            triggerConfig.tag_name = form.trigger_tag;
        } else if (form.trigger_type === 'scheduled_time') {
            triggerConfig.time = form.trigger_time;
            if (form.trigger_tag) triggerConfig.tag_name = form.trigger_tag;
        }

        const payload = {
            name: form.name,
            description: form.description || null,
            trigger_type: form.trigger_type,
            trigger_config: triggerConfig,
            conditions: form.conditions,
            actions: form.actions,
            priority: Number(form.priority),
            cooldown_seconds: Number(form.cooldown_seconds),
            stop_on_match: form.stop_on_match,
            is_active: form.is_active,
        };

        try {
            if (editing) {
                await api.put(`/automations/${editing.id}`, payload);
                toast.push('Automation rule updated.', 'success');
            } else {
                await api.post('/automations', payload);
                toast.push('Automation rule created.', 'success');
            }
            setModalOpen(false);
            loadRules();
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    async function handleToggle(rule: AutomationRule) {
        try {
            await api.post(`/automations/${rule.id}/toggle`);
            loadRules();
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    async function handleDelete() {
        if (!deleteTarget) return;
        setSaving(true);
        try {
            await api.delete(`/automations/${deleteTarget.id}`);
            setDeleteTarget(null);
            toast.push('Automation deleted.', 'success');
            loadRules();
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex rounded-lg border border-slate-200 bg-white p-1">
                    {(['rules', 'executions', 'logs'] as const).map((t) => (
                        <button
                            key={t}
                            type="button"
                            onClick={() => {
                                setTab(t);
                                if (t !== 'rules') loadHistory();
                            }}
                            className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                                tab === t ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            {t === 'rules' ? 'Automation Rules' : t === 'executions' ? 'Execution History' : 'Logs'}
                        </button>
                    ))}
                </div>
                <Button size="sm" onClick={openCreate}>
                    <Plus className="h-3.5 w-3.5" />
                    Create Automation
                </Button>
            </div>

            {tab === 'rules' && (
                <Card title="Rule-Based Automations" subtitle="Automatically reply, tag contacts, notify admins, or trigger AI">
                    {loading ? (
                        <LoadingState label="Loading automation rules..." />
                    ) : rules.length === 0 ? (
                        <EmptyState
                            icon={<Workflow className="h-6 w-6" />}
                            title="No automation rules yet"
                            description="Create a keyword or first-message rule to automate WhatsApp replies safely."
                            action={<Button onClick={openCreate}>Create First Rule</Button>}
                        />
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {rules.map((rule) => (
                                <div key={rule.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                                    <div className="space-y-1">
                                        <div className="flex items-center gap-2">
                                            <h4 className="text-sm font-semibold text-slate-900">{rule.name}</h4>
                                            <StatusBadge status={rule.is_active ? 'open' : 'archived'} label={rule.is_active ? 'Enabled' : 'Disabled'} />
                                        </div>
                                        <p className="text-xs text-slate-500">
                                            Trigger: <strong>{TRIGGER_LABELS[rule.trigger_type] || rule.trigger_type}</strong>
                                            {rule.trigger_type === 'keyword_detected' && rule.trigger_config?.keywords && (
                                                <span> ({Array.isArray(rule.trigger_config.keywords) ? rule.trigger_config.keywords.join(', ') : rule.trigger_config.keywords})</span>
                                            )}
                                            {' · '}
                                            {rule.actions?.length || 0} action(s) · Cooldown: {rule.cooldown_seconds}s · Runs: {rule.executions_count ?? 0}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <Button size="sm" variant="secondary" onClick={() => handleToggle(rule)}>
                                            <Power className="h-3.5 w-3.5" />
                                            {rule.is_active ? 'Disable' : 'Enable'}
                                        </Button>
                                        <Button size="sm" variant="secondary" onClick={() => openEdit(rule)}>
                                            <Pencil className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(rule)}>
                                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>
            )}

            {tab === 'executions' && (
                <Card title="Execution History" subtitle="Recent automation triggers and outcomes">
                    {executions.length === 0 ? (
                        <EmptyState title="No executions yet" description="Triggered rules will log each execution here." />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead>
                                    <tr className="border-b border-slate-200 text-slate-500">
                                        <th className="py-2 pr-3">Rule</th>
                                        <th className="py-2 pr-3">Contact</th>
                                        <th className="py-2 pr-3">Status</th>
                                        <th className="py-2 pr-3">Time</th>
                                        <th className="py-2">Error</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {executions.map((ex) => (
                                        <tr key={ex.id}>
                                            <td className="py-2.5 pr-3 font-medium text-slate-800">{ex.rule?.name || `#${ex.automation_rule_id}`}</td>
                                            <td className="py-2.5 pr-3 text-slate-600">{ex.contact?.name || ex.contact?.whatsapp_number || '—'}</td>
                                            <td className="py-2.5 pr-3">
                                                <StatusBadge status={ex.status} />
                                            </td>
                                            <td className="py-2.5 pr-3 text-slate-500">{new Date(ex.created_at).toLocaleString()}</td>
                                            <td className="py-2.5 text-rose-600">{ex.error_message || '—'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>
            )}

            {tab === 'logs' && (
                <Card title="Automation Logs" subtitle="Step-by-step action logs and error diagnostics">
                    {logs.length === 0 ? (
                        <EmptyState title="No logs recorded" description="Detailed step logs appear as rules execute." />
                    ) : (
                        <div className="space-y-2 text-xs">
                            {logs.map((l) => (
                                <div key={l.id} className="flex items-start justify-between rounded-lg border border-slate-200 px-3 py-2">
                                    <div>
                                        <span className={`font-semibold uppercase mr-2 ${l.level === 'error' ? 'text-rose-600' : 'text-emerald-700'}`}>
                                            [{l.level}]
                                        </span>
                                        <span className="font-medium text-slate-800">{l.rule?.name ? `${l.rule.name}: ` : ''}</span>
                                        <span className="text-slate-600">{l.message}</span>
                                    </div>
                                    <span className="text-slate-400 shrink-0 ml-2">{new Date(l.created_at).toLocaleString()}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>
            )}

            <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Automation Rule' : 'Create Automation Rule'} maxWidth="max-w-2xl">
                <form onSubmit={handleSave} className="space-y-4">
                    <Input label="Rule Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    <Input label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Select
                            label="Trigger"
                            value={form.trigger_type}
                            onChange={(e) => setForm({ ...form, trigger_type: e.target.value as AutomationRule['trigger_type'] })}
                        >
                            {Object.entries(TRIGGER_LABELS).map(([k, v]) => (
                                <option key={k} value={k}>
                                    {v}
                                </option>
                            ))}
                        </Select>

                        {form.trigger_type === 'keyword_detected' && (
                            <Input
                                label="Keywords (comma-separated)"
                                value={form.trigger_keywords}
                                onChange={(e) => setForm({ ...form, trigger_keywords: e.target.value })}
                                placeholder="PRICE, QUOTE, COST"
                            />
                        )}
                        {(form.trigger_type === 'contact_tag' || form.trigger_type === 'scheduled_time') && (
                            <Input
                                label="Contact Tag Name"
                                value={form.trigger_tag}
                                onChange={(e) => setForm({ ...form, trigger_tag: e.target.value })}
                                placeholder="VIP"
                            />
                        )}
                        {form.trigger_type === 'scheduled_time' && (
                            <Input label="Daily Time (24h HH:MM)" value={form.trigger_time} onChange={(e) => setForm({ ...form, trigger_time: e.target.value })} />
                        )}
                    </div>

                    {/* Conditions */}
                    <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <div>
                                <span className="text-xs font-semibold text-slate-800">Additional Conditions (Optional)</span>
                                <p className="text-[11px] text-slate-500">
                                    ALL added conditions must pass. Leave empty if your Trigger already matches keywords.
                                </p>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => setForm({ ...form, conditions: [...form.conditions, { type: 'keyword_contains', value: '' }] })}
                            >
                                + Condition
                            </Button>
                        </div>
                        {form.conditions.filter((c) => c.type === 'keyword_contains').length > 1 && (
                            <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                                Multiple &quot;Message contains keyword&quot; rows require <strong>ALL</strong> of them in the same message. To match
                                <strong> ANY</strong> keyword (e.g. Hi, Hello, Hey), put them comma-separated in one field or in the Trigger above.
                            </div>
                        )}
                        {form.conditions.map((cond, idx) => (
                            <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                                <Select
                                    value={cond.type}
                                    onChange={(e) => {
                                        const next = [...form.conditions];
                                        next[idx] = { ...cond, type: e.target.value as AutomationCondition['type'] };
                                        setForm({ ...form, conditions: next });
                                    }}
                                >
                                    <option value="keyword_contains">Message contains keyword</option>
                                    <option value="has_tag">Contact has tag</option>
                                    <option value="within_time_window">Within time window</option>
                                    <option value="outside_time_window">Outside working hours</option>
                                    <option value="when_away_mode">When Busy / Away mode is ON</option>
                                    <option value="has_active_conversation">Has open conversation</option>
                                    <option value="automation_enabled">Global automation enabled</option>
                                </Select>
                                {cond.type === 'within_time_window' || cond.type === 'outside_time_window' ? (
                                    <div className="flex gap-1">
                                        <Input
                                            placeholder="09:00"
                                            value={cond.start || '09:00'}
                                            onChange={(e) => {
                                                const next = [...form.conditions];
                                                next[idx] = { ...cond, start: e.target.value };
                                                setForm({ ...form, conditions: next });
                                            }}
                                        />
                                        <Input
                                            placeholder="18:00"
                                            value={cond.end || '18:00'}
                                            onChange={(e) => {
                                                const next = [...form.conditions];
                                                next[idx] = { ...cond, end: e.target.value };
                                                setForm({ ...form, conditions: next });
                                            }}
                                        />
                                    </div>
                                ) : (
                                    <Input
                                        placeholder={
                                            cond.type === 'keyword_contains'
                                                ? 'Comma-separated (e.g. Hi, Hello, Hey)'
                                                : 'Value (if applicable)'
                                        }
                                        value={cond.value || ''}
                                        onChange={(e) => {
                                            const next = [...form.conditions];
                                            next[idx] = { ...cond, value: e.target.value };
                                            setForm({ ...form, conditions: next });
                                        }}
                                    />
                                )}
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setForm({ ...form, conditions: form.conditions.filter((_, i) => i !== idx) })}
                                >
                                    Remove
                                </Button>
                            </div>
                        ))}
                    </div>

                    {/* Actions */}
                    <div className="rounded-lg border border-slate-200 p-3 space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-800">Actions (Executed in Order)</span>
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => setForm({ ...form, actions: [...form.actions, { type: 'send_text', text: '' }] })}
                            >
                                + Action
                            </Button>
                        </div>
                        {form.actions.map((action, idx) => (
                            <div key={idx} className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <Select
                                        value={action.type}
                                        onChange={(e) => {
                                            const next = [...form.actions];
                                            next[idx] = { type: e.target.value as AutomationAction['type'] };
                                            setForm({ ...form, actions: next });
                                        }}
                                    >
                                        <option value="send_text">Send Text Message</option>
                                        <option value="send_template">Send Saved Template</option>
                                        <option value="add_tag">Add Contact Tag</option>
                                        <option value="remove_tag">Remove Contact Tag</option>
                                        <option value="wait_duration">Wait (Scheduled Delay)</option>
                                        <option value="notify_admin">Notify Administrator</option>
                                        <option value="trigger_ai">Trigger AI Response</option>
                                    </Select>
                                    {form.actions.length > 1 && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => setForm({ ...form, actions: form.actions.filter((_, i) => i !== idx) })}
                                        >
                                            Remove
                                        </Button>
                                    )}
                                </div>

                                {action.type === 'send_text' && (
                                    <Textarea
                                        rows={2}
                                        placeholder="Reply text (supports {{name}})"
                                        value={action.text || ''}
                                        onChange={(e) => {
                                            const next = [...form.actions];
                                            next[idx] = { ...action, text: e.target.value };
                                            setForm({ ...form, actions: next });
                                        }}
                                    />
                                )}
                                {action.type === 'send_template' && (
                                    <Select
                                        value={action.template_id || ''}
                                        onChange={(e) => {
                                            const next = [...form.actions];
                                            next[idx] = { ...action, template_id: Number(e.target.value) };
                                            setForm({ ...form, actions: next });
                                        }}
                                    >
                                        <option value="">Select template...</option>
                                        {templates.map((t) => (
                                            <option key={t.id} value={t.id}>
                                                {t.name}
                                            </option>
                                        ))}
                                    </Select>
                                )}
                                {(action.type === 'add_tag' || action.type === 'remove_tag') && (
                                    <Input
                                        placeholder="Tag name"
                                        value={action.tag_name || ''}
                                        onChange={(e) => {
                                            const next = [...form.actions];
                                            next[idx] = { ...action, tag_name: e.target.value };
                                            setForm({ ...form, actions: next });
                                        }}
                                    />
                                )}
                                {action.type === 'wait_duration' && (
                                    <Input
                                        type="number"
                                        min={1}
                                        label="Delay in seconds (queued job)"
                                        value={action.seconds ?? 10}
                                        onChange={(e) => {
                                            const next = [...form.actions];
                                            next[idx] = { ...action, seconds: Number(e.target.value) };
                                            setForm({ ...form, actions: next });
                                        }}
                                    />
                                )}
                                {action.type === 'notify_admin' && (
                                    <Input
                                        placeholder="Notification note for audit log"
                                        value={action.message || ''}
                                        onChange={(e) => {
                                            const next = [...form.actions];
                                            next[idx] = { ...action, message: e.target.value };
                                            setForm({ ...form, actions: next });
                                        }}
                                    />
                                )}
                            </div>
                        ))}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-center">
                        <Input
                            label="Priority"
                            type="number"
                            value={form.priority}
                            onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
                        />
                        <Input
                            label="Cooldown (seconds)"
                            type="number"
                            min={0}
                            value={form.cooldown_seconds}
                            onChange={(e) => setForm({ ...form, cooldown_seconds: Number(e.target.value) })}
                        />
                        <label className="flex items-center gap-2 text-xs text-slate-700 mt-4 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={form.stop_on_match}
                                onChange={(e) => setForm({ ...form, stop_on_match: e.target.checked })}
                                className="rounded border-slate-300 text-emerald-600"
                            />
                            Stop matching further rules
                        </label>
                    </div>

                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={saving}>
                            Save Automation
                        </Button>
                    </div>
                </form>
            </Modal>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDelete}
                title="Delete Automation?"
                message={`Delete automation rule "${deleteTarget?.name}"?`}
                confirmText="Delete"
                loading={saving}
            />
        </div>
    );
}

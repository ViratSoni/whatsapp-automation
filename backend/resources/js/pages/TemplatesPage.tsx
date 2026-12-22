import React, { useEffect, useState } from 'react';
import { Eye, FileText, Info, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import {
    Button,
    Card,
    ConfirmDialog,
    EmptyState,
    Input,
    LoadingState,
    Modal,
    SearchInput,
    Select,
    StatusBadge,
    Textarea,
    useToast,
} from '@/components/ui';
import { MessageTemplate } from '@/types';

export function TemplatesPage() {
    const toast = useToast();
    const [templates, setTemplates] = useState<MessageTemplate[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');

    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<MessageTemplate | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<MessageTemplate | null>(null);
    const [previewTarget, setPreviewTarget] = useState<MessageTemplate | null>(null);
    const [previewVars, setPreviewVars] = useState<Record<string, string>>({});
    const [previewOutput, setPreviewOutput] = useState('');

    const [form, setForm] = useState({
        name: '',
        category: 'general',
        template_scope: 'local_reusable' as 'local_reusable' | 'meta_reference',
        type: 'text' as 'text' | 'media',
        body: '',
        is_active: true,
    });
    const [saving, setSaving] = useState(false);

    async function load() {
        setLoading(true);
        try {
            const res = await api.get('/templates', {
                params: { search: search || undefined, category: categoryFilter },
            });
            setTemplates(res.data.data || []);
        } catch (err) {
            toast.push(getErrorMessage(err, 'Failed to load templates.'), 'error');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        load();
    }, [search, categoryFilter]);

    function openCreate() {
        setEditing(null);
        setForm({
            name: '',
            category: 'general',
            template_scope: 'local_reusable',
            type: 'text',
            body: "Hello {{name}},\n\nThank you for contacting us. How can we help you today?",
            is_active: true,
        });
        setFormOpen(true);
    }

    function openEdit(t: MessageTemplate) {
        setEditing(t);
        setForm({
            name: t.name,
            category: t.category,
            template_scope: t.template_scope,
            type: t.type,
            body: t.body,
            is_active: t.is_active,
        });
        setFormOpen(true);
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        try {
            if (editing) {
                await api.put(`/templates/${editing.id}`, form);
                toast.push('Template updated.', 'success');
            } else {
                await api.post('/templates', form);
                toast.push('Template created.', 'success');
            }
            setFormOpen(false);
            load();
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    async function handleDelete() {
        if (!deleteTarget) return;
        setSaving(true);
        try {
            await api.delete(`/templates/${deleteTarget.id}`);
            toast.push('Template deleted.', 'success');
            setDeleteTarget(null);
            load();
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    function openPreview(t: MessageTemplate) {
        const defaults: Record<string, string> = {};
        (t.variables || []).forEach((v) => {
            defaults[v] = v === 'name' ? 'Alex' : v === 'company' ? 'Acme Corp' : `[${v}]`;
        });
        setPreviewVars(defaults);
        setPreviewTarget(t);
        renderPreview(t, defaults);
    }

    function renderPreview(t: MessageTemplate, vars: Record<string, string>) {
        let out = t.body;
        Object.entries(vars).forEach(([k, v]) => {
            out = out.replaceAll(`{{${k}}}`, v);
        });
        setPreviewOutput(out);
    }

    return (
        <div className="space-y-5">
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 flex items-start gap-2.5 text-xs text-sky-900">
                <Info className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                <div>
                    <strong>Local Reusable Templates vs. Meta-Approved Templates:</strong> Templates created here are local reusable
                    WhatsApp message templates for your Inbox, Automations, and Campaigns. Baileys connects via WhatsApp Web protocol
                    and does not provide Meta Cloud API template submission/approval.
                </div>
            </div>

            <Card
                title="Message Templates"
                subtitle="Create reusable message templates with dynamic {{variables}}"
                actions={
                    <Button size="sm" onClick={openCreate}>
                        <Plus className="h-3.5 w-3.5" />
                        New Template
                    </Button>
                }
            >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
                    <div className="sm:col-span-2">
                        <SearchInput value={search} onChange={setSearch} placeholder="Search templates..." />
                    </div>
                    <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                        <option value="all">All Categories</option>
                        <option value="general">General</option>
                        <option value="greeting">Greeting</option>
                        <option value="support">Support</option>
                        <option value="follow_up">Follow Up</option>
                        <option value="marketing">Marketing</option>
                    </Select>
                </div>

                {loading ? (
                    <LoadingState label="Loading templates..." />
                ) : templates.length === 0 ? (
                    <EmptyState
                        icon={<FileText className="h-6 w-6" />}
                        title="No message templates"
                        description="Create reusable templates with {{name}} or {{company}} placeholders for automations and campaigns."
                        action={<Button onClick={openCreate}>Create Template</Button>}
                    />
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {templates.map((t) => (
                            <div key={t.id} className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between bg-white">
                                <div>
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <h4 className="text-sm font-semibold text-slate-900">{t.name}</h4>
                                            <div className="flex items-center gap-1.5 mt-1">
                                                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 capitalize">
                                                    {t.category.replace('_', ' ')}
                                                </span>
                                                <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">
                                                    {t.template_scope === 'local_reusable' ? 'Local Reusable' : 'Meta Reference'}
                                                </span>
                                            </div>
                                        </div>
                                        <StatusBadge status={t.is_active ? 'open' : 'archived'} label={t.is_active ? 'Active' : 'Inactive'} />
                                    </div>
                                    <p className="mt-3 text-xs text-slate-600 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 border border-slate-100">
                                        {t.body}
                                    </p>
                                    {(t.variables || []).length > 0 && (
                                        <div className="mt-2 flex flex-wrap gap-1">
                                            {t.variables?.map((v) => (
                                                <code key={v} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                                                    {`{{${v}}}`}
                                                </code>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end gap-1.5">
                                    <Button size="sm" variant="secondary" onClick={() => openPreview(t)}>
                                        <Eye className="h-3.5 w-3.5" />
                                        Preview
                                    </Button>
                                    <Button size="sm" variant="secondary" onClick={() => openEdit(t)}>
                                        <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(t)}>
                                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit Template' : 'Create Template'}>
                <form onSubmit={handleSave} className="space-y-4">
                    <Input label="Template Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    <div className="grid grid-cols-2 gap-3">
                        <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                            <option value="general">General</option>
                            <option value="greeting">Greeting</option>
                            <option value="support">Support</option>
                            <option value="follow_up">Follow Up</option>
                            <option value="marketing">Marketing</option>
                        </Select>
                        <Select
                            label="Template Scope"
                            value={form.template_scope}
                            onChange={(e) => setForm({ ...form, template_scope: e.target.value as 'local_reusable' | 'meta_reference' })}
                        >
                            <option value="local_reusable">Local Reusable</option>
                            <option value="meta_reference">Meta Reference</option>
                        </Select>
                    </div>
                    <Textarea
                        label="Message Body (use {{name}}, {{phone}}, {{company}})"
                        rows={5}
                        required
                        value={form.body}
                        onChange={(e) => setForm({ ...form, body: e.target.value })}
                    />
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={form.is_active}
                            onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                            className="rounded border-slate-300 text-emerald-600"
                        />
                        Template is active
                    </label>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={saving}>
                            Save Template
                        </Button>
                    </div>
                </form>
            </Modal>

            <Modal open={Boolean(previewTarget)} onClose={() => setPreviewTarget(null)} title="Template Preview">
                {previewTarget && (
                    <div className="space-y-4">
                        {(previewTarget.variables || []).length > 0 && (
                            <div className="grid grid-cols-2 gap-3">
                                {previewTarget.variables?.map((v) => (
                                    <Input
                                        key={v}
                                        label={`Variable: ${v}`}
                                        value={previewVars[v] || ''}
                                        onChange={(e) => {
                                            const next = { ...previewVars, [v]: e.target.value };
                                            setPreviewVars(next);
                                            renderPreview(previewTarget, next);
                                        }}
                                    />
                                ))}
                            </div>
                        )}
                        <div className="rounded-xl bg-emerald-600 text-white p-4 text-sm whitespace-pre-wrap">{previewOutput}</div>
                    </div>
                )}
            </Modal>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDelete}
                title="Delete Template?"
                message={`Delete template "${deleteTarget?.name}"?`}
                confirmText="Delete"
                loading={saving}
            />
        </div>
    );
}

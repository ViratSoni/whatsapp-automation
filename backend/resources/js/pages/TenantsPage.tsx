import React, { useEffect, useState } from 'react';
import {
    Activity,
    ArrowRightLeft,
    BookOpen,
    Check,
    Copy,
    Download,
    KeyRound,
    Pencil,
    Plus,
    RefreshCw,
    Shield,
    Trash2,
    Webhook,
} from 'lucide-react';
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
import { Tenant, WebhookDelivery } from '@/types';

export function TenantsPage({
    activeTenantId,
    onSwitchTenant,
    onTenantsChanged,
}: {
    activeTenantId: number;
    onSwitchTenant: (id: number) => void;
    onTenantsChanged: () => void;
}) {
    const toast = useToast();
    const [tenants, setTenants] = useState<Tenant[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<Tenant | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<Tenant | null>(null);
    const [rotateTarget, setRotateTarget] = useState<Tenant | null>(null);
    const [secretModal, setSecretModal] = useState<{
        title: string;
        apiSecretKey?: string;
        webhookSecret?: string;
    } | null>(null);
    const [webhookModalTenant, setWebhookModalTenant] = useState<Tenant | null>(null);
    const [webhookLogs, setWebhookLogs] = useState<WebhookDelivery[]>([]);
    const [docsModalOpen, setDocsModalOpen] = useState(false);
    const [copiedTenantId, setCopiedTenantId] = useState<number | null>(null);

    const [form, setForm] = useState({
        name: '',
        email: '',
        whatsapp_number: '',
        status: 'active' as 'active' | 'suspended',
        webhook_url: '',
        rate_limit_per_minute: 60,
        notes: '',
    });

    async function load() {
        setLoading(true);
        try {
            const res = await api.get('/tenants');
            setTenants(res.data.data || []);
        } catch (err) {
            toast.push(getErrorMessage(err, 'Failed to load customer accounts.'), 'error');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        load();
    }, []);

    async function copyText(text: string, label: string): Promise<boolean> {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            toast.push(`${label} copied to clipboard.`, 'success');
            return true;
        } catch {
            return false;
        }
    }

    async function handleCopyTenantKey(t: Tenant) {
        try {
            const res = await api.post(`/tenants/${t.id}/reveal-key`);
            const secret = res.data.data.api_secret_key as string;
            const copied = await copyText(secret, `API key for ${t.name}`);
            if (copied) {
                setCopiedTenantId(t.id);
                setTimeout(() => {
                    setCopiedTenantId((prev) => (prev === t.id ? null : prev));
                }, 2000);
            } else {
                setSecretModal({
                    title: `API Secret Key for ${t.name}`,
                    apiSecretKey: secret,
                });
            }
        } catch (err) {
            toast.push(getErrorMessage(err, 'Unable to copy API key.'), 'error');
        }
    }

    function openCreate() {
        setEditing(null);
        setForm({
            name: '',
            email: '',
            whatsapp_number: '',
            status: 'active',
            webhook_url: '',
            rate_limit_per_minute: 60,
            notes: '',
        });
        setCreateOpen(true);
    }

    function openEdit(t: Tenant) {
        setEditing(t);
        setForm({
            name: t.name,
            email: t.email || '',
            whatsapp_number: t.whatsapp_number || '',
            status: t.status,
            webhook_url: t.webhook_url || '',
            rate_limit_per_minute: t.rate_limit_per_minute,
            notes: t.notes || '',
        });
        setCreateOpen(true);
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        try {
            if (editing) {
                await api.put(`/tenants/${editing.id}`, form);
                toast.push('Customer updated.', 'success');
                setCreateOpen(false);
            } else {
                const res = await api.post('/tenants', form);
                setCreateOpen(false);
                setSecretModal({
                    title: `Credentials for ${res.data.data.tenant.name}`,
                    apiSecretKey: res.data.data.api_secret_key,
                    webhookSecret: res.data.data.webhook_secret,
                });
                toast.push('Customer account created.', 'success');
            }
            load();
            onTenantsChanged();
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    async function handleRotateKey() {
        if (!rotateTarget) return;
        setSaving(true);
        try {
            const res = await api.post(`/tenants/${rotateTarget.id}/rotate-key`);
            setRotateTarget(null);
            setSecretModal({
                title: `New API Secret Key for ${res.data.data.tenant.name}`,
                apiSecretKey: res.data.data.api_secret_key,
            });
            load();
            toast.push('API secret key rotated.', 'success');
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
            await api.delete(`/tenants/${deleteTarget.id}`);
            setDeleteTarget(null);
            toast.push('Customer workspace deleted.', 'success');
            load();
            onTenantsChanged();
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    async function openWebhookLogs(t: Tenant) {
        setWebhookModalTenant(t);
        try {
            const res = await api.get(`/tenants/${t.id}/webhooks`);
            setWebhookLogs(res.data.data || []);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://wp.denalan.com';

    return (
        <div className="space-y-6">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-900">
                <Shield className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                    <strong>SaaS Security Model:</strong> Customers never log into your admin console. Each customer gets an isolated
                    WhatsApp instance (1 account = 1 WhatsApp number) and a unique <code>wp_live_...</code> API secret key stored only as a
                    SHA-256 hash. Random callers without that secret key cannot request QR codes, view status, or send messages.
                </div>
            </div>

            <Card
                title="Customer Accounts & API Secret Keys"
                subtitle="Provision isolated WhatsApp API tenants and manage their secret keys"
                actions={
                    <Button size="sm" onClick={openCreate}>
                        <Plus className="h-3.5 w-3.5" />
                        Create Customer
                    </Button>
                }
            >
                {loading ? (
                    <LoadingState label="Loading customer accounts..." />
                ) : tenants.length === 0 ? (
                    <EmptyState
                        icon={<KeyRound className="h-6 w-6" />}
                        title="No customer workspaces"
                        description="Create a customer workspace to generate their dedicated WhatsApp API secret key."
                        action={<Button onClick={openCreate}>Create Customer</Button>}
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                                    <th className="py-2.5 pr-3">Customer</th>
                                    <th className="py-2.5 pr-3">Mobile Number</th>
                                    <th className="py-2.5 pr-3">API Key</th>
                                    <th className="py-2.5 pr-3">WhatsApp</th>
                                    <th className="py-2.5 pr-3">Usage</th>
                                    <th className="py-2.5 pr-3">Rate Limit</th>
                                    <th className="py-2.5 pr-3">Status</th>
                                    <th className="py-2.5 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {tenants.map((t) => {
                                    const isCurrent = t.id === activeTenantId;
                                    return (
                                        <tr key={t.id} className={isCurrent ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'}>
                                            <td className="py-3 pr-3">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-semibold text-slate-900">{t.name}</span>
                                                    {isCurrent && (
                                                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                                                            Active View
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-slate-400 font-mono">{t.account_key}</p>
                                            </td>
                                            <td className="py-3 pr-3 font-mono text-slate-700">
                                                {t.whatsapp_number ? `+${t.whatsapp_number}` : <span className="text-slate-400 font-sans">Not set</span>}
                                            </td>
                                            <td className="py-3 pr-3 font-mono text-slate-700">
                                                <div className="inline-flex items-center gap-1.5">
                                                    <span>{t.api_key_prefix}••••</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCopyTenantKey(t)}
                                                        title={
                                                            t.has_copyable_key
                                                                ? 'Copy full API secret key'
                                                                : 'Legacy key — rotate once to enable copying'
                                                        }
                                                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-sans text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                                    >
                                                        {copiedTenantId === t.id ? (
                                                            <>
                                                                <Check className="h-3 w-3 text-emerald-600" />
                                                                <span className="text-emerald-700">Copied</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Copy className="h-3 w-3" />
                                                                <span>Copy</span>
                                                            </>
                                                        )}
                                                    </button>
                                                </div>
                                            </td>
                                            <td className="py-3 pr-3">
                                                <div className="space-y-0.5">
                                                    <StatusBadge status={t.whatsapp?.status || 'disconnected'} />
                                                    {t.whatsapp?.phone_number && (
                                                        <p className="font-mono text-[11px] text-slate-500">+{t.whatsapp.phone_number}</p>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="py-3 pr-3 text-slate-600">
                                                {t.stats?.contacts ?? 0} contacts · {t.stats?.messages ?? 0} msgs
                                            </td>
                                            <td className="py-3 pr-3 text-slate-600">{t.rate_limit_per_minute}/min</td>
                                            <td className="py-3 pr-3">
                                                <StatusBadge status={t.status === 'active' ? 'open' : 'failed'} label={t.status} />
                                            </td>
                                            <td className="py-3 text-right">
                                                <div className="inline-flex items-center gap-1">
                                                    {!isCurrent && (
                                                        <Button
                                                            size="sm"
                                                            variant="secondary"
                                                            onClick={() => onSwitchTenant(t.id)}
                                                            title="Manage this workspace in UI"
                                                        >
                                                            <ArrowRightLeft className="h-3.5 w-3.5" />
                                                            Switch
                                                        </Button>
                                                    )}
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => setRotateTarget(t)}
                                                        title="Rotate API Secret Key"
                                                    >
                                                        <RefreshCw className="h-3.5 w-3.5 text-amber-600" />
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => openWebhookLogs(t)}
                                                        title="Webhook Deliveries"
                                                    >
                                                        <Webhook className="h-3.5 w-3.5 text-sky-600" />
                                                    </Button>
                                                    <Button size="sm" variant="ghost" onClick={() => openEdit(t)} title="Edit Customer">
                                                        <Pencil className="h-3.5 w-3.5" />
                                                    </Button>
                                                    {t.slug !== 'default' && t.id !== 1 && (
                                                        <Button
                                                            size="sm"
                                                            variant="ghost"
                                                            onClick={() => setDeleteTarget(t)}
                                                            title="Delete Customer"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                                        </Button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            <Card
                title="Customer Developer API & Postman Collection"
                subtitle="Complete /api/v1 endpoints for QR pairing, text/PDF/media messaging, statuses, contacts, automations & campaigns"
                actions={
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setDocsModalOpen(true)}>
                            <BookOpen className="h-3.5 w-3.5" />
                            Full API Reference
                        </Button>
                        <a
                            href="/api/tenants/postman-collection"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                            <Download className="h-3.5 w-3.5" />
                            Download Postman Collection
                        </a>
                    </div>
                }
            >
                <div className="space-y-3 text-xs">
                    <div className="rounded-lg bg-slate-950 text-slate-100 p-4 font-mono overflow-x-auto space-y-2">
                        <p className="text-emerald-400"># 1. Start WhatsApp connection &amp; poll QR code</p>
                        <p>{`curl -X POST ${originUrl}/api/v1/whatsapp/connect -H "Authorization: Bearer YOUR_SECRET_KEY"`}</p>
                        <p>{`curl ${originUrl}/api/v1/whatsapp/status -H "Authorization: Bearer YOUR_SECRET_KEY"`}</p>
                        <p className="text-emerald-400 pt-2"># 2. Send Text Message</p>
                        <p>{`curl -X POST ${originUrl}/api/v1/messages/send -H "Authorization: Bearer YOUR_SECRET_KEY" -H "Content-Type: application/json" -d '{"phone_number":"919033802545","content":"Hello from API!"}'`}</p>
                        <p className="text-emerald-400 pt-2"># 3. Send PDF Attachment (multipart/form-data) &amp; Check Status</p>
                        <p>{`curl -X POST ${originUrl}/api/v1/messages/send -H "Authorization: Bearer YOUR_SECRET_KEY" -F "phone_number=919033802545" -F "content=Invoice PDF" -F "attachment=@invoice.pdf"`}</p>
                        <p>{`curl ${originUrl}/api/v1/messages/1 -H "Authorization: Bearer YOUR_SECRET_KEY"`}</p>
                    </div>
                    <p className="text-slate-500 flex items-center gap-1.5">
                        <Activity className="h-3.5 w-3.5 text-emerald-600" />
                        <span>
                            Outbound webhooks sign every payload with <code>X-Webhook-Signature: sha256=HMAC(body, webhook_secret)</code>.
                            JSON base64 PDFs (<code>media_base64</code>, <code>media_mime</code>, <code>media_filename</code>) are also supported.
                        </span>
                    </p>
                </div>
            </Card>

            {/* Create / Edit Modal */}
            <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={editing ? 'Edit Customer Account' : 'Create Customer Account'}>
                <form onSubmit={handleSave} className="space-y-4">
                    <Input
                        label="Customer / Business Name"
                        required
                        placeholder="Acme Dental Clinic"
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                    <Input
                        label="Customer WhatsApp Mobile Number (with country code, 1 number = 1 account)"
                        required={!editing || editing.slug !== 'default'}
                        placeholder="919876543210"
                        value={form.whatsapp_number}
                        onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                            label="Customer Email"
                            type="email"
                            placeholder="dev@acmedental.com"
                            value={form.email}
                            onChange={(e) => setForm({ ...form, email: e.target.value })}
                        />
                        <Input
                            label="API Rate Limit (req/min)"
                            type="number"
                            min={1}
                            max={600}
                            value={form.rate_limit_per_minute}
                            onChange={(e) => setForm({ ...form, rate_limit_per_minute: Number(e.target.value) })}
                        />
                    </div>
                    {editing && editing.slug !== 'default' && (
                        <Select
                            label="Account Status"
                            value={form.status}
                            onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'suspended' })}
                        >
                            <option value="active">Active</option>
                            <option value="suspended">Suspended (Blocks API calls)</option>
                        </Select>
                    )}
                    <Input
                        label="Outbound Webhook URL (optional)"
                        type="url"
                        placeholder="https://customer-app.com/webhooks/whatsapp"
                        value={form.webhook_url}
                        onChange={(e) => setForm({ ...form, webhook_url: e.target.value })}
                    />
                    <Textarea label="Internal Notes" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={saving}>
                            {editing ? 'Save Changes' : 'Create & Generate Secret Key'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* One-Time Secret Key Modal */}
            <Modal open={Boolean(secretModal)} onClose={() => setSecretModal(null)} title={secretModal?.title || 'Secret Credentials'}>
                {secretModal && (
                    <div className="space-y-4">
                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                            Copy and store these credentials securely now. For security, the full secret key is{' '}
                            <strong>never stored in plain text</strong> and cannot be viewed again.
                        </div>

                        {secretModal.apiSecretKey && (
                            <div className="space-y-1">
                                <label className="text-xs font-medium text-slate-700">Customer API Secret Key (Bearer)</label>
                                <div className="flex gap-2">
                                    <input
                                        readOnly
                                        value={secretModal.apiSecretKey}
                                        className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900"
                                    />
                                    <Button size="sm" variant="secondary" onClick={() => copyText(secretModal.apiSecretKey!, 'API secret key')}>
                                        <Copy className="h-3.5 w-3.5" />
                                        Copy
                                    </Button>
                                </div>
                            </div>
                        )}

                        {secretModal.webhookSecret && (
                            <div className="space-y-1">
                                <label className="text-xs font-medium text-slate-700">Webhook Signing Secret</label>
                                <div className="flex gap-2">
                                    <input
                                        readOnly
                                        value={secretModal.webhookSecret}
                                        className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900"
                                    />
                                    <Button size="sm" variant="secondary" onClick={() => copyText(secretModal.webhookSecret!, 'Webhook secret')}>
                                        <Copy className="h-3.5 w-3.5" />
                                        Copy
                                    </Button>
                                </div>
                            </div>
                        )}

                        <div className="flex justify-end">
                            <Button onClick={() => setSecretModal(null)}>Done</Button>
                        </div>
                    </div>
                )}
            </Modal>

            {/* Webhook Logs Modal */}
            <Modal
                open={Boolean(webhookModalTenant)}
                onClose={() => setWebhookModalTenant(null)}
                title={`Webhook Deliveries · ${webhookModalTenant?.name || ''}`}
                maxWidth="max-w-2xl"
            >
                {webhookLogs.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">No outbound webhook deliveries recorded yet.</p>
                ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                        {webhookLogs.map((w) => (
                            <div key={w.id} className="py-2.5 flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="font-medium text-slate-900">
                                        {w.event} {w.http_status ? `(HTTP ${w.http_status})` : ''}
                                    </p>
                                    <p className="text-slate-500 truncate">{w.url}</p>
                                    {w.error_message && <p className="text-rose-600 mt-0.5">{w.error_message}</p>}
                                </div>
                                <StatusBadge status={w.status === 'delivered' ? 'completed' : 'failed'} label={w.status} />
                            </div>
                        ))}
                    </div>
                )}
            </Modal>

            <ConfirmDialog
                open={Boolean(rotateTarget)}
                onClose={() => setRotateTarget(null)}
                onConfirm={handleRotateKey}
                title="Rotate Customer API Secret Key?"
                message={`Rotating the API key for "${rotateTarget?.name}" will immediately invalidate their existing secret key.`}
                confirmText="Rotate Secret Key"
                loading={saving}
            />

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDelete}
                title="Delete Customer Account?"
                message={`Delete "${deleteTarget?.name}"? Their WhatsApp session will be logged out and all API requests will stop working.`}
                confirmText="Delete Customer"
                loading={saving}
            />

            {/* Full Customer API Reference Modal */}
            <Modal open={docsModalOpen} onClose={() => setDocsModalOpen(false)} title="Customer API v1 Reference" maxWidth="max-w-3xl">
                <div className="space-y-4 text-xs text-slate-700">
                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                        <p className="font-semibold text-slate-900">Authentication Header</p>
                        <p className="font-mono mt-1 text-slate-700">Authorization: Bearer wp_live_your_secret_key</p>
                    </div>

                    {[
                        {
                            group: '1. Account & WhatsApp QR Session',
                            items: [
                                ['GET /api/v1/account', 'Account info, registered number, rate limit & live status'],
                                ['POST /api/v1/whatsapp/connect', 'Start isolated Baileys session & generate QR'],
                                ['GET /api/v1/whatsapp/status', 'Poll status & base64 PNG qr_code'],
                                ['POST /api/v1/whatsapp/disconnect', 'Disconnect or pass {"logout":true} to unlink'],
                            ],
                        },
                        {
                            group: '2. Sending Messages, PDFs & Checking Statuses',
                            items: [
                                ['POST /api/v1/messages/send', 'Send text, template_id + variables, multipart attachment (PDF/images/docs up to 16MB), or JSON media_base64'],
                                ['GET /api/v1/messages', 'List messages (filter ?status=pending|sent|delivered|read|failed, ?direction=, ?phone_number=)'],
                                ['GET /api/v1/messages/{id}', 'Get delivery status & error_message for a single message'],
                            ],
                        },
                        {
                            group: '3. Conversations, Contacts & Tags',
                            items: [
                                ['GET /api/v1/conversations', 'List/search conversations'],
                                ['GET /api/v1/conversations/{id}/messages', 'Fetch chat history'],
                                ['PATCH /api/v1/conversations/{id}', 'Update status or human_takeover'],
                                ['GET / POST /api/v1/contacts', 'List/create contacts (also GET/PUT/DELETE /{id}, /import, /export)'],
                                ['GET / POST / DELETE /api/v1/tags', 'Manage customer tags'],
                            ],
                        },
                        {
                            group: '4. Templates, Automations, Campaigns & Reports',
                            items: [
                                ['GET / POST / PUT / DELETE /api/v1/templates', 'Manage reusable templates & /preview'],
                                ['GET / POST / PUT / DELETE /api/v1/automations', 'Create keyword/trigger rules, /toggle, /executions, /logs'],
                                ['GET / POST /api/v1/campaigns', 'Create & control campaigns (/start, /pause, /resume, /cancel)'],
                                ['GET /api/v1/reports', 'Date-filtered messaging & campaign analytics'],
                                ['GET /api/v1/webhooks', 'Inspect outbound webhook delivery logs'],
                            ],
                        },
                    ].map((section) => (
                        <div key={section.group} className="rounded-lg border border-slate-200 overflow-hidden">
                            <div className="bg-slate-100 px-3 py-2 font-semibold text-slate-900">{section.group}</div>
                            <div className="divide-y divide-slate-100">
                                {section.items.map(([ep, desc]) => (
                                    <div key={ep} className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                                        <code className="font-mono text-emerald-700 font-medium">{ep}</code>
                                        <span className="text-slate-500">{desc}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </Modal>
        </div>
    );
}

import React, { useEffect, useState } from 'react';
import { Download, Eye, MessageSquare, Pencil, Plus, Tag as TagIcon, Trash2, Upload, Users } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import {
    Button,
    Card,
    ConfirmDialog,
    EmptyState,
    Input,
    LoadingState,
    Modal,
    Pagination,
    SearchInput,
    Select,
    StatusBadge,
    Textarea,
    useToast,
} from '@/components/ui';
import { Contact, Tag } from '@/types';

export function ContactsPage({ onOpenConversation }: { onOpenConversation: (conversationId: number) => void }) {
    const toast = useToast();
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [tags, setTags] = useState<Tag[]>([]);
    const [page, setPage] = useState(1);
    const [lastPage, setLastPage] = useState(1);
    const [search, setSearch] = useState('');
    const [tagFilter, setTagFilter] = useState('');
    const [consentFilter, setConsentFilter] = useState('all');
    const [loading, setLoading] = useState(true);

    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<Contact | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<Contact | null>(null);
    const [detailContact, setDetailContact] = useState<Contact | null>(null);
    const [tagModalOpen, setTagModalOpen] = useState(false);
    const [importModalOpen, setImportModalOpen] = useState(false);

    const [formState, setFormState] = useState({
        name: '',
        whatsapp_number: '',
        email: '',
        company: '',
        notes: '',
        consent_status: 'pending' as 'pending' | 'opted_in' | 'opted_out',
        consent_source: '',
        tag_ids: [] as number[],
    });
    const [saving, setSaving] = useState(false);
    const [newTagName, setNewTagName] = useState('');
    const [importFile, setImportFile] = useState<File | null>(null);

    async function loadContacts(targetPage = page) {
        setLoading(true);
        try {
            const res = await api.get('/contacts', {
                params: {
                    page: targetPage,
                    search: search || undefined,
                    tag_id: tagFilter || undefined,
                    consent_status: consentFilter,
                },
            });
            setContacts(res.data.data.data || []);
            setPage(res.data.data.current_page || 1);
            setLastPage(res.data.data.last_page || 1);
        } catch (err) {
            toast.push(getErrorMessage(err, 'Failed to load contacts.'), 'error');
        } finally {
            setLoading(false);
        }
    }

    async function loadTags() {
        try {
            const res = await api.get('/tags');
            setTags(res.data.data || []);
        } catch {}
    }

    useEffect(() => {
        loadTags();
    }, []);

    useEffect(() => {
        loadContacts(1);
    }, [search, tagFilter, consentFilter]);

    function openCreate() {
        setEditing(null);
        setFormState({
            name: '',
            whatsapp_number: '',
            email: '',
            company: '',
            notes: '',
            consent_status: 'pending',
            consent_source: '',
            tag_ids: [],
        });
        setFormOpen(true);
    }

    function openEdit(c: Contact) {
        setEditing(c);
        setFormState({
            name: c.name || '',
            whatsapp_number: c.whatsapp_number,
            email: c.email || '',
            company: c.company || '',
            notes: c.notes || '',
            consent_status: c.consent_status,
            consent_source: c.consent_source || '',
            tag_ids: (c.tags || []).map((t) => t.id),
        });
        setFormOpen(true);
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        try {
            if (editing) {
                await api.put(`/contacts/${editing.id}`, formState);
                toast.push('Contact updated.', 'success');
            } else {
                await api.post('/contacts', formState);
                toast.push('Contact created.', 'success');
            }
            setFormOpen(false);
            loadContacts(page);
        } catch (err) {
            toast.push(getErrorMessage(err, 'Unable to save contact.'), 'error');
        } finally {
            setSaving(false);
        }
    }

    async function handleDelete() {
        if (!deleteTarget) return;
        setSaving(true);
        try {
            await api.delete(`/contacts/${deleteTarget.id}`);
            toast.push('Contact deleted.', 'success');
            setDeleteTarget(null);
            loadContacts(page);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    async function handleOpenProfile(id: number) {
        try {
            const res = await api.get(`/contacts/${id}`);
            setDetailContact(res.data.data);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    async function handleStartChat(contactId: number) {
        try {
            const res = await api.post(`/contacts/${contactId}/conversation`);
            onOpenConversation(res.data.data.id);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    async function handleCreateTag(e: React.FormEvent) {
        e.preventDefault();
        if (!newTagName.trim()) return;
        try {
            await api.post('/tags', { name: newTagName.trim() });
            setNewTagName('');
            loadTags();
            toast.push('Tag created.', 'success');
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    async function handleDeleteTag(id: number) {
        try {
            await api.delete(`/tags/${id}`);
            loadTags();
            loadContacts(page);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    async function handleImport(e: React.FormEvent) {
        e.preventDefault();
        if (!importFile) return;
        setSaving(true);
        try {
            const form = new FormData();
            form.append('file', importFile);
            const res = await api.post('/contacts/import', form, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            toast.push(res.data.message || 'CSV imported.', 'success');
            setImportModalOpen(false);
            setImportFile(null);
            loadContacts(1);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="space-y-5">
            <Card
                title="Contacts"
                subtitle="Manage customer profiles, tags, and opt-in consent records"
                actions={
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setTagModalOpen(true)}>
                            <TagIcon className="h-3.5 w-3.5" />
                            Tags
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setImportModalOpen(true)}>
                            <Upload className="h-3.5 w-3.5" />
                            Import CSV
                        </Button>
                        <a
                            href="/api/contacts/export"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                            <Download className="h-3.5 w-3.5" />
                            Export
                        </a>
                        <Button size="sm" onClick={openCreate}>
                            <Plus className="h-3.5 w-3.5" />
                            Add Contact
                        </Button>
                    </div>
                }
            >
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-5">
                    <div className="md:col-span-2">
                        <SearchInput value={search} onChange={setSearch} placeholder="Search name, WhatsApp number, email, company..." />
                    </div>
                    <Select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
                        <option value="">All Tags</option>
                        {tags.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.name}
                            </option>
                        ))}
                    </Select>
                    <Select value={consentFilter} onChange={(e) => setConsentFilter(e.target.value)}>
                        <option value="all">All Consent Statuses</option>
                        <option value="opted_in">Opted In</option>
                        <option value="pending">Pending</option>
                        <option value="opted_out">Opted Out</option>
                    </Select>
                </div>

                {loading ? (
                    <LoadingState label="Loading contacts..." />
                ) : contacts.length === 0 ? (
                    <EmptyState
                        icon={<Users className="h-6 w-6" />}
                        title="No contacts found"
                        description="Add a contact manually, import a CSV, or receive an incoming WhatsApp message."
                        action={<Button onClick={openCreate}>Add First Contact</Button>}
                    />
                ) : (
                    <>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead>
                                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                                        <th className="py-2.5 pr-4">Name</th>
                                        <th className="py-2.5 pr-4">WhatsApp Number</th>
                                        <th className="py-2.5 pr-4">Company</th>
                                        <th className="py-2.5 pr-4">Tags</th>
                                        <th className="py-2.5 pr-4">Consent</th>
                                        <th className="py-2.5 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {contacts.map((c) => (
                                        <tr key={c.id} className="hover:bg-slate-50/80">
                                            <td className="py-3 pr-4">
                                                <p className="font-medium text-slate-900">{c.name || c.whatsapp_number}</p>
                                                {c.email && <p className="text-xs text-slate-400">{c.email}</p>}
                                            </td>
                                            <td className="py-3 pr-4 font-mono text-xs text-slate-700">+{c.whatsapp_number}</td>
                                            <td className="py-3 pr-4 text-xs text-slate-600">{c.company || '—'}</td>
                                            <td className="py-3 pr-4">
                                                <div className="flex flex-wrap gap-1">
                                                    {(c.tags || []).map((t) => (
                                                        <span key={t.id} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                                                            {t.name}
                                                        </span>
                                                    ))}
                                                </div>
                                            </td>
                                            <td className="py-3 pr-4">
                                                <StatusBadge status={c.consent_status} />
                                            </td>
                                            <td className="py-3 text-right">
                                                <div className="inline-flex items-center gap-1">
                                                    <Button size="sm" variant="ghost" onClick={() => handleStartChat(c.id)} title="Message in Inbox">
                                                        <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
                                                    </Button>
                                                    <Button size="sm" variant="ghost" onClick={() => handleOpenProfile(c.id)} title="View Profile">
                                                        <Eye className="h-3.5 w-3.5" />
                                                    </Button>
                                                    <Button size="sm" variant="ghost" onClick={() => openEdit(c)} title="Edit">
                                                        <Pencil className="h-3.5 w-3.5" />
                                                    </Button>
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
                        <Pagination currentPage={page} lastPage={lastPage} onPageChange={(p) => loadContacts(p)} />
                    </>
                )}
            </Card>

            {/* Create / Edit Contact Modal */}
            <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit Contact' : 'Add Contact'}>
                <form onSubmit={handleSave} className="space-y-4">
                    <Input label="Full Name" value={formState.name} onChange={(e) => setFormState({ ...formState, name: e.target.value })} />
                    <Input
                        label="WhatsApp Number (with country code)"
                        required
                        placeholder="919876543210"
                        value={formState.whatsapp_number}
                        onChange={(e) => setFormState({ ...formState, whatsapp_number: e.target.value })}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input label="Email" type="email" value={formState.email} onChange={(e) => setFormState({ ...formState, email: e.target.value })} />
                        <Input label="Company" value={formState.company} onChange={(e) => setFormState({ ...formState, company: e.target.value })} />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Select
                            label="Consent Status"
                            value={formState.consent_status}
                            onChange={(e) => setFormState({ ...formState, consent_status: e.target.value as 'pending' | 'opted_in' | 'opted_out' })}
                        >
                            <option value="pending">Pending</option>
                            <option value="opted_in">Opted In</option>
                            <option value="opted_out">Opted Out</option>
                        </Select>
                        <Input
                            label="Consent Source"
                            placeholder="website_form, manual_entry"
                            value={formState.consent_source}
                            onChange={(e) => setFormState({ ...formState, consent_source: e.target.value })}
                        />
                    </div>
                    {tags.length > 0 && (
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1.5">Tags</label>
                            <div className="flex flex-wrap gap-1.5">
                                {tags.map((t) => {
                                    const selected = formState.tag_ids.includes(t.id);
                                    return (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() =>
                                                setFormState({
                                                    ...formState,
                                                    tag_ids: selected
                                                        ? formState.tag_ids.filter((id) => id !== t.id)
                                                        : [...formState.tag_ids, t.id],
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
                    )}
                    <Textarea label="Notes" rows={3} value={formState.notes} onChange={(e) => setFormState({ ...formState, notes: e.target.value })} />
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={saving}>
                            {editing ? 'Update Contact' : 'Create Contact'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Contact Profile Modal */}
            <Modal open={Boolean(detailContact)} onClose={() => setDetailContact(null)} title="Contact Profile" maxWidth="max-w-2xl">
                {detailContact && (
                    <div className="space-y-4 text-sm">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                            <div>
                                <h4 className="font-semibold text-slate-900">{detailContact.name || detailContact.whatsapp_number}</h4>
                                <p className="text-xs font-mono text-slate-500">+{detailContact.whatsapp_number}</p>
                            </div>
                            <StatusBadge status={detailContact.consent_status} />
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                            <div>
                                <span className="text-slate-500">Email:</span> <span className="text-slate-800">{detailContact.email || '—'}</span>
                            </div>
                            <div>
                                <span className="text-slate-500">Company:</span> <span className="text-slate-800">{detailContact.company || '—'}</span>
                            </div>
                            <div>
                                <span className="text-slate-500">Source:</span> <span className="text-slate-800">{detailContact.source}</span>
                            </div>
                            <div>
                                <span className="text-slate-500">Consent Source:</span>{' '}
                                <span className="text-slate-800">{detailContact.consent_source || '—'}</span>
                            </div>
                        </div>
                        <div>
                            <h5 className="text-xs font-semibold text-slate-700 mb-2">Consent History</h5>
                            {(detailContact.consents || []).length === 0 ? (
                                <p className="text-xs text-slate-400">No consent events recorded.</p>
                            ) : (
                                <div className="space-y-1.5">
                                    {detailContact.consents?.map((c) => (
                                        <div key={c.id} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                                            <span>
                                                <strong>{c.status}</strong> via {c.source}
                                            </span>
                                            <span className="text-slate-400">{new Date(c.created_at).toLocaleString()}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                        <div>
                            <h5 className="text-xs font-semibold text-slate-700 mb-2">Conversations</h5>
                            {(detailContact.conversations || []).length === 0 ? (
                                <p className="text-xs text-slate-400">No conversations yet.</p>
                            ) : (
                                <div className="space-y-1.5">
                                    {detailContact.conversations?.map((conv) => (
                                        <div key={conv.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs">
                                            <span className="truncate">{conv.last_message_preview || 'Empty conversation'}</span>
                                            <Button
                                                size="sm"
                                                variant="secondary"
                                                onClick={() => {
                                                    setDetailContact(null);
                                                    onOpenConversation(conv.id);
                                                }}
                                            >
                                                Open
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </Modal>

            {/* Tags Modal */}
            <Modal open={tagModalOpen} onClose={() => setTagModalOpen(false)} title="Manage Tags">
                <form onSubmit={handleCreateTag} className="flex gap-2 mb-4">
                    <div className="flex-1">
                        <Input placeholder="New tag name (e.g. VIP, Lead)" value={newTagName} onChange={(e) => setNewTagName(e.target.value)} />
                    </div>
                    <Button type="submit">Add</Button>
                </form>
                <div className="divide-y divide-slate-100">
                    {tags.map((t) => (
                        <div key={t.id} className="py-2 flex items-center justify-between text-sm">
                            <span>
                                {t.name} <span className="text-xs text-slate-400">({t.contacts_count ?? 0})</span>
                            </span>
                            <Button size="sm" variant="ghost" onClick={() => handleDeleteTag(t.id)}>
                                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                            </Button>
                        </div>
                    ))}
                </div>
            </Modal>

            {/* CSV Import Modal */}
            <Modal open={importModalOpen} onClose={() => setImportModalOpen(false)} title="Import Contacts (CSV)">
                <form onSubmit={handleImport} className="space-y-4">
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                        CSV columns supported: <code>name, whatsapp_number, email, company, notes, consent_status</code>. Imported contacts default to{' '}
                        <strong>pending</strong> consent and are never sent marketing campaigns unless explicitly opted in.
                    </div>
                    <input
                        type="file"
                        accept=".csv,text/csv"
                        onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                        className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-xs file:font-medium file:text-emerald-700"
                        required
                    />
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" onClick={() => setImportModalOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" loading={saving}>
                            Import CSV
                        </Button>
                    </div>
                </form>
            </Modal>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDelete}
                title="Delete Contact?"
                message={`Delete ${deleteTarget?.name || deleteTarget?.whatsapp_number}? This action soft-deletes the contact record.`}
                confirmText="Delete Contact"
                loading={saving}
            />
        </div>
    );
}

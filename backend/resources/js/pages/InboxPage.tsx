import React, { useEffect, useRef, useState } from 'react';
import {
    AlertCircle,
    Check,
    CheckCheck,
    Clock,
    Hand,
    Inbox as InboxIcon,
    Paperclip,
    Send,
    Tag as TagIcon,
    User as UserIcon,
    X,
} from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Button, EmptyState, LoadingState, SearchInput, Select, StatusBadge, Textarea, useToast } from '@/components/ui';
import { Conversation, Message, Tag } from '@/types';

function DeliveryIcon({ status }: { status: Message['status'] }) {
    if (status === 'read') return <span title="Read"><CheckCheck className="h-3.5 w-3.5 text-sky-500" /></span>;
    if (status === 'delivered') return <span title="Delivered"><CheckCheck className="h-3.5 w-3.5 text-slate-400" /></span>;
    if (status === 'sent') return <span title="Sent"><Check className="h-3.5 w-3.5 text-slate-400" /></span>;
    if (status === 'failed') return <span title="Failed"><AlertCircle className="h-3.5 w-3.5 text-rose-500" /></span>;
    return <span title="Pending"><Clock className="h-3 w-3 text-slate-400" /></span>;
}

export function InboxPage({ initialConversationId }: { initialConversationId?: number | null }) {
    const toast = useToast();
    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [selectedId, setSelectedId] = useState<number | null>(initialConversationId ?? null);
    const [activeConv, setActiveConv] = useState<Conversation | null>(null);
    const [messages, setMessages] = useState<Message[]>([]);
    const [tags, setTags] = useState<Tag[]>([]);

    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [unreadOnly, setUnreadOnly] = useState(false);

    const [loadingList, setLoadingList] = useState(true);
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [draft, setDraft] = useState('');
    const [attachment, setAttachment] = useState<File | null>(null);
    const [sending, setSending] = useState(false);
    const [notesDraft, setNotesDraft] = useState('');
    const [savingNotes, setSavingNotes] = useState(false);

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    async function fetchConversations(silent = false) {
        if (!silent) setLoadingList(true);
        try {
            const res = await api.get('/conversations', {
                params: {
                    search: search || undefined,
                    status: statusFilter,
                    unread_only: unreadOnly ? 1 : 0,
                    per_page: 50,
                },
            });
            const list: Conversation[] = res.data.data.data || [];
            setConversations(list);
            if (!selectedId && list.length > 0) {
                setSelectedId(list[0].id);
            }
        } catch (err) {
            if (!silent) toast.push(getErrorMessage(err, 'Failed to load conversations.'), 'error');
        } finally {
            if (!silent) setLoadingList(false);
        }
    }

    async function fetchMessages(convId: number, markRead = true, silent = false) {
        if (!silent) setLoadingMessages(true);
        try {
            const res = await api.get(`/conversations/${convId}/messages`, {
                params: { mark_read: markRead ? 1 : 0 },
            });
            setActiveConv(res.data.data.conversation);
            setMessages(res.data.data.messages || []);
            setNotesDraft(res.data.data.conversation?.contact?.notes || '');
        } catch (err) {
            if (!silent) toast.push(getErrorMessage(err, 'Failed to load messages.'), 'error');
        } finally {
            if (!silent) setLoadingMessages(false);
        }
    }

    useEffect(() => {
        api.get('/tags')
            .then((res) => setTags(res.data.data || []))
            .catch(() => {});
    }, []);

    useEffect(() => {
        fetchConversations();
    }, [search, statusFilter, unreadOnly]);

    useEffect(() => {
        if (initialConversationId) {
            setSelectedId(initialConversationId);
        }
    }, [initialConversationId]);

    useEffect(() => {
        if (selectedId) {
            fetchMessages(selectedId, true, false);
        } else {
            setActiveConv(null);
            setMessages([]);
        }
    }, [selectedId]);

    // Real-time inbox polling (every 3 seconds)
    useEffect(() => {
        const timer = setInterval(() => {
            fetchConversations(true);
            if (selectedId) {
                fetchMessages(selectedId, true, true);
            }
        }, 3000);
        return () => clearInterval(timer);
    }, [selectedId, search, statusFilter, unreadOnly]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages.length, selectedId]);

    async function handleSend(e: React.FormEvent) {
        e.preventDefault();
        if (!selectedId || (!draft.trim() && !attachment)) return;

        setSending(true);
        try {
            const form = new FormData();
            form.append('conversation_id', String(selectedId));
            if (draft.trim()) form.append('content', draft.trim());
            if (attachment) form.append('attachment', attachment);

            const res = await api.post('/messages/send', form, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });

            const sentMsg: Message = res.data.data;
            setMessages((prev) => (prev.some((m) => m.id === sentMsg.id) ? prev : [...prev, sentMsg]));
            setDraft('');
            setAttachment(null);
            fetchConversations(true);
        } catch (err) {
            toast.push(getErrorMessage(err, 'Failed to send message.'), 'error');
            fetchMessages(selectedId, true, true);
        } finally {
            setSending(false);
        }
    }

    async function toggleHumanTakeover() {
        if (!activeConv) return;
        try {
            const res = await api.patch(`/conversations/${activeConv.id}`, {
                human_takeover: !activeConv.human_takeover,
            });
            setActiveConv(res.data.data);
            toast.push(
                res.data.data.human_takeover
                    ? 'Human takeover enabled. Automations & AI paused for this chat.'
                    : 'Human takeover disabled. Automations resumed.',
                'info'
            );
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    async function updateConvStatus(status: 'open' | 'resolved' | 'archived') {
        if (!activeConv) return;
        try {
            const res = await api.patch(`/conversations/${activeConv.id}`, { status });
            setActiveConv(res.data.data);
            fetchConversations(true);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    async function saveContactNotes() {
        if (!activeConv?.contact) return;
        setSavingNotes(true);
        try {
            await api.put(`/contacts/${activeConv.contact.id}`, { notes: notesDraft });
            toast.push('Customer notes saved.', 'success');
            fetchMessages(activeConv.id, false, true);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSavingNotes(false);
        }
    }

    async function toggleTag(tagId: number) {
        if (!activeConv?.contact) return;
        const currentIds = (activeConv.contact.tags || []).map((t) => t.id);
        const nextIds = currentIds.includes(tagId) ? currentIds.filter((id) => id !== tagId) : [...currentIds, tagId];
        try {
            await api.put(`/contacts/${activeConv.contact.id}`, { tag_ids: nextIds });
            fetchMessages(activeConv.id, false, true);
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        }
    }

    return (
        <div className="h-[calc(100vh-7.5rem)] rounded-xl border border-slate-200 bg-white overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            {/* Column 1: Conversations */}
            <div className="lg:col-span-3 border-r border-slate-200 flex flex-col min-h-0">
                <div className="p-3 border-b border-slate-100 space-y-2.5">
                    <SearchInput value={search} onChange={setSearch} placeholder="Search name, phone, message..." />
                    <div className="flex items-center gap-2">
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-emerald-500"
                        >
                            <option value="all">All chats</option>
                            <option value="open">Open</option>
                            <option value="resolved">Resolved</option>
                            <option value="archived">Archived</option>
                        </select>
                        <button
                            type="button"
                            onClick={() => setUnreadOnly(!unreadOnly)}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                                unreadOnly
                                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                        >
                            Unread
                        </button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                    {loadingList ? (
                        <LoadingState label="Loading chats..." />
                    ) : conversations.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                            No conversations match your filter.
                        </div>
                    ) : (
                        conversations.map((conv) => {
                            const active = conv.id === selectedId;
                            return (
                                <button
                                    key={conv.id}
                                    type="button"
                                    onClick={() => setSelectedId(conv.id)}
                                    className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer ${
                                        active ? 'bg-emerald-50/70 border-l-2 border-l-emerald-600' : 'hover:bg-slate-50'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-sm font-medium text-slate-900 truncate">
                                            {conv.contact?.name || conv.contact?.whatsapp_number}
                                        </p>
                                        <span className="text-[11px] text-slate-400 shrink-0">
                                            {conv.last_message_at ? new Date(conv.last_message_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                                        </span>
                                    </div>
                                    <p className="text-[11px] text-slate-400 font-mono">+{conv.contact?.whatsapp_number}</p>
                                    <div className="flex items-center justify-between gap-2 mt-1">
                                        <p className="text-xs text-slate-500 truncate">{conv.last_message_preview || 'No messages yet'}</p>
                                        {conv.unread_count > 0 && (
                                            <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shrink-0">
                                                {conv.unread_count}
                                            </span>
                                        )}
                                    </div>
                                </button>
                            );
                        })
                    )}
                </div>
            </div>

            {/* Column 2: Chat Stream */}
            <div className="lg:col-span-6 flex flex-col min-h-0 bg-slate-50/60">
                {!activeConv ? (
                    <div className="flex-1 flex items-center justify-center p-6">
                        <EmptyState
                            icon={<InboxIcon className="h-6 w-6" />}
                            title="Select a conversation"
                            description="Choose a conversation from the left column to view history and send replies."
                        />
                    </div>
                ) : (
                    <>
                        <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <div className="flex items-center gap-2">
                                    <h3 className="text-sm font-semibold text-slate-900">
                                        {activeConv.contact?.name || activeConv.contact?.whatsapp_number}
                                    </h3>
                                    <StatusBadge status={activeConv.status} />
                                </div>
                                <p className="text-xs text-slate-500 font-mono">+{activeConv.contact?.whatsapp_number}</p>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    size="sm"
                                    variant={activeConv.human_takeover ? 'primary' : 'secondary'}
                                    onClick={toggleHumanTakeover}
                                >
                                    <Hand className="h-3.5 w-3.5" />
                                    {activeConv.human_takeover ? 'Human Takeover Active' : 'Take Over'}
                                </Button>
                                <Select
                                    value={activeConv.status}
                                    onChange={(e) => updateConvStatus(e.target.value as 'open' | 'resolved' | 'archived')}
                                    className="py-1.5 text-xs w-28"
                                >
                                    <option value="open">Open</option>
                                    <option value="resolved">Resolved</option>
                                    <option value="archived">Archived</option>
                                </Select>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-4 space-y-3">
                            {loadingMessages ? (
                                <LoadingState label="Loading conversation..." />
                            ) : messages.length === 0 ? (
                                <div className="text-center text-xs text-slate-400 py-10">
                                    No messages in this conversation yet. Send the first message below.
                                </div>
                            ) : (
                                messages.map((msg) => {
                                    const outgoing = msg.direction === 'outgoing';
                                    return (
                                        <div key={msg.id} className={`flex ${outgoing ? 'justify-end' : 'justify-start'}`}>
                                            <div
                                                className={`max-w-[78%] rounded-xl px-3.5 py-2.5 text-sm shadow-xs ${
                                                    outgoing
                                                        ? 'bg-emerald-600 text-white'
                                                        : 'bg-white border border-slate-200 text-slate-800'
                                                }`}
                                            >
                                                {msg.type !== 'text' && (
                                                    <div className={`text-[11px] font-medium mb-1 ${outgoing ? 'text-emerald-100' : 'text-slate-500'}`}>
                                                        [{msg.type.toUpperCase()}] {msg.media_name || ''}
                                                    </div>
                                                )}
                                                {msg.media_path && msg.type === 'image' && (
                                                    <img src={msg.media_path} alt="attachment" className="rounded-lg max-h-52 mb-1.5" />
                                                )}
                                                {msg.content && <p className="whitespace-pre-wrap break-words">{msg.content}</p>}
                                                {msg.status === 'failed' && msg.error_message && (
                                                    <p className="mt-1 text-[11px] rounded bg-rose-950/30 px-2 py-0.5 text-rose-100">
                                                        Failed: {msg.error_message}
                                                    </p>
                                                )}
                                                <div
                                                    className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                                                        outgoing ? 'text-emerald-100' : 'text-slate-400'
                                                    }`}
                                                >
                                                    <span>
                                                        {new Date(msg.sent_at || msg.created_at).toLocaleTimeString([], {
                                                            hour: '2-digit',
                                                            minute: '2-digit',
                                                        })}
                                                    </span>
                                                    {outgoing && <DeliveryIcon status={msg.status} />}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                            <div ref={messagesEndRef} />
                        </div>

                        <form onSubmit={handleSend} className="bg-white border-t border-slate-200 p-3 space-y-2">
                            {attachment && (
                                <div className="flex items-center justify-between rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-700">
                                    <span className="truncate">Attachment: {attachment.name}</span>
                                    <button type="button" onClick={() => setAttachment(null)} className="text-slate-500 hover:text-slate-800">
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            )}
                            <div className="flex items-end gap-2">
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    className="hidden"
                                    onChange={(e) => setAttachment(e.target.files?.[0] || null)}
                                />
                                <Button
                                    type="button"
                                    variant="secondary"
                                    onClick={() => fileInputRef.current?.click()}
                                    title="Attach file"
                                >
                                    <Paperclip className="h-4 w-4" />
                                </Button>
                                <textarea
                                    rows={1}
                                    value={draft}
                                    onChange={(e) => setDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !e.shiftKey) {
                                            e.preventDefault();
                                            handleSend(e);
                                        }
                                    }}
                                    placeholder="Type a WhatsApp message..."
                                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 resize-none"
                                />
                                <Button type="submit" loading={sending} disabled={!draft.trim() && !attachment}>
                                    <Send className="h-4 w-4" />
                                    Send
                                </Button>
                            </div>
                        </form>
                    </>
                )}
            </div>

            {/* Column 3: Customer Info */}
            <div className="hidden lg:flex lg:col-span-3 border-l border-slate-200 flex-col min-h-0 overflow-y-auto p-4 space-y-5 bg-white">
                {!activeConv?.contact ? (
                    <p className="text-xs text-slate-400 text-center py-8">No customer selected</p>
                ) : (
                    <>
                        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
                            <div className="h-10 w-10 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                                <UserIcon className="h-5 w-5" />
                            </div>
                            <div className="min-w-0">
                                <h4 className="text-sm font-semibold text-slate-900 truncate">
                                    {activeConv.contact.name || activeConv.contact.whatsapp_number}
                                </h4>
                                <p className="text-xs text-slate-500 font-mono">+{activeConv.contact.whatsapp_number}</p>
                            </div>
                        </div>

                        <div className="space-y-2 text-xs">
                            <div className="flex justify-between">
                                <span className="text-slate-500">Consent</span>
                                <StatusBadge status={activeConv.contact.consent_status} />
                            </div>
                            {activeConv.contact.email && (
                                <div className="flex justify-between gap-2">
                                    <span className="text-slate-500">Email</span>
                                    <span className="text-slate-800 truncate">{activeConv.contact.email}</span>
                                </div>
                            )}
                            {activeConv.contact.company && (
                                <div className="flex justify-between gap-2">
                                    <span className="text-slate-500">Company</span>
                                    <span className="text-slate-800 truncate">{activeConv.contact.company}</span>
                                </div>
                            )}
                            <div className="flex justify-between">
                                <span className="text-slate-500">Automation / AI</span>
                                <span className="font-medium text-slate-800">
                                    {activeConv.human_takeover ? 'Paused (Human)' : 'Active'}
                                </span>
                            </div>
                        </div>

                        <div className="border-t border-slate-100 pt-4 space-y-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                                <TagIcon className="h-3.5 w-3.5 text-slate-500" />
                                <span>Contact Tags</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {tags.length === 0 ? (
                                    <span className="text-xs text-slate-400">No tags created yet</span>
                                ) : (
                                    tags.map((tag) => {
                                        const applied = activeConv.contact?.tags?.some((t) => t.id === tag.id);
                                        return (
                                            <button
                                                key={tag.id}
                                                type="button"
                                                onClick={() => toggleTag(tag.id)}
                                                className={`rounded-full px-2.5 py-0.5 text-xs font-medium border transition-colors cursor-pointer ${
                                                    applied
                                                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                                        : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                                                }`}
                                            >
                                                {applied ? '✓ ' : '+ '}
                                                {tag.name}
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        </div>

                        <div className="border-t border-slate-100 pt-4 space-y-2">
                            <Textarea
                                label="Customer Notes"
                                rows={4}
                                value={notesDraft}
                                onChange={(e) => setNotesDraft(e.target.value)}
                                placeholder="Internal notes about this customer..."
                            />
                            <Button size="sm" variant="secondary" className="w-full" onClick={saveContactNotes} loading={savingNotes}>
                                Save Notes
                            </Button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

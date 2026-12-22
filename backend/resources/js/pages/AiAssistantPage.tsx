import React, { useEffect, useState } from 'react';
import { Bot, Plus, Send, Trash2 } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Button, Card, Input, LoadingState, Select, StatusBadge, Textarea, useToast } from '@/components/ui';

interface FaqItem {
    question: string;
    answer: string;
}

export function AiAssistantPage() {
    const toast = useToast();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);

    const [form, setForm] = useState({
        ai_enabled: false,
        ai_provider: 'openai',
        ai_model: 'gpt-4o-mini',
        ai_tone: 'professional and helpful',
        ai_system_instructions: '',
        ai_business_info: '',
        ai_faqs: [] as FaqItem[],
        ai_fallback_response: '',
        ai_openai_api_key: '',
    });
    const [hasApiKey, setHasApiKey] = useState(false);
    const [logs, setLogs] = useState<any[]>([]);
    const [testPrompt, setTestPrompt] = useState('What are your working hours?');
    const [testReply, setTestReply] = useState<string | null>(null);

    async function load() {
        setLoading(true);
        try {
            const res = await api.get('/ai/config');
            const d = res.data.data;
            setForm({
                ai_enabled: Boolean(d.ai_enabled),
                ai_provider: d.ai_provider || 'openai',
                ai_model: d.ai_model || 'gpt-4o-mini',
                ai_tone: d.ai_tone || 'professional and helpful',
                ai_system_instructions: d.ai_system_instructions || '',
                ai_business_info: d.ai_business_info || '',
                ai_faqs: Array.isArray(d.ai_faqs) ? d.ai_faqs : [],
                ai_fallback_response: d.ai_fallback_response || '',
                ai_openai_api_key: '',
            });
            setHasApiKey(Boolean(d.has_api_key));
            setLogs(d.logs || []);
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
            const res = await api.put('/ai/config', form);
            setHasApiKey(Boolean(res.data.data.has_api_key));
            setForm((prev) => ({ ...prev, ai_openai_api_key: '' }));
            toast.push('AI assistant settings saved.', 'success');
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    async function handleTest(e: React.FormEvent) {
        e.preventDefault();
        setTesting(true);
        try {
            const res = await api.post('/ai/test', { prompt: testPrompt });
            setTestReply(res.data.data.reply);
            load();
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setTesting(false);
        }
    }

    if (loading) return <LoadingState label="Loading AI assistant configuration..." />;

    return (
        <div className="space-y-6 max-w-5xl">
            <form onSubmit={handleSave} className="space-y-6">
                <Card
                    title="AI Customer Support Assistant"
                    subtitle="Configure optional OpenAI-powered responses grounded strictly in your business knowledge"
                    actions={
                        <Button type="submit" loading={saving}>
                            Save AI Settings
                        </Button>
                    }
                >
                    <div className="space-y-4">
                        <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3.5 cursor-pointer">
                            <div>
                                <p className="text-sm font-medium text-slate-900">Enable AI Auto-Replies</p>
                                <p className="text-xs text-slate-500">
                                    Automatically responds to incoming queries unless a rule matched or Human Takeover is active.
                                </p>
                            </div>
                            <input
                                type="checkbox"
                                checked={form.ai_enabled}
                                onChange={(e) => setForm({ ...form, ai_enabled: e.target.checked })}
                                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                            />
                        </label>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <Select
                                label="AI Provider"
                                value={form.ai_provider}
                                onChange={(e) => setForm({ ...form, ai_provider: e.target.value })}
                            >
                                <option value="openai">OpenAI Compatible</option>
                            </Select>
                            <Input
                                label="Model"
                                value={form.ai_model}
                                onChange={(e) => setForm({ ...form, ai_model: e.target.value })}
                            />
                            <Input
                                label="Response Tone"
                                value={form.ai_tone}
                                onChange={(e) => setForm({ ...form, ai_tone: e.target.value })}
                            />
                        </div>

                        <Input
                            label={`API Key (${hasApiKey ? 'Configured securely on backend — leave blank to keep existing' : 'Not set — fallback mode active'})`}
                            type="password"
                            placeholder="sk-..."
                            value={form.ai_openai_api_key}
                            onChange={(e) => setForm({ ...form, ai_openai_api_key: e.target.value })}
                        />

                        <Textarea
                            label="System Instructions"
                            rows={3}
                            value={form.ai_system_instructions}
                            onChange={(e) => setForm({ ...form, ai_system_instructions: e.target.value })}
                        />

                        <Textarea
                            label="Business Information & Knowledge Base"
                            rows={4}
                            placeholder="Describe your products, services, working hours, location, pricing rules..."
                            value={form.ai_business_info}
                            onChange={(e) => setForm({ ...form, ai_business_info: e.target.value })}
                        />

                        <Textarea
                            label="Fallback Response (used when answer is unknown or API key is unset)"
                            rows={2}
                            value={form.ai_fallback_response}
                            onChange={(e) => setForm({ ...form, ai_fallback_response: e.target.value })}
                        />

                        <div className="rounded-lg border border-slate-200 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-800">Frequently Asked Questions (FAQs)</span>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => setForm({ ...form, ai_faqs: [...form.ai_faqs, { question: '', answer: '' }] })}
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    Add FAQ
                                </Button>
                            </div>
                            {form.ai_faqs.length === 0 ? (
                                <p className="text-xs text-slate-400">No FAQs added yet.</p>
                            ) : (
                                form.ai_faqs.map((faq, idx) => (
                                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start rounded-lg bg-slate-50 p-3">
                                        <div className="sm:col-span-5">
                                            <Input
                                                placeholder="Customer question"
                                                value={faq.question}
                                                onChange={(e) => {
                                                    const next = [...form.ai_faqs];
                                                    next[idx] = { ...faq, question: e.target.value };
                                                    setForm({ ...form, ai_faqs: next });
                                                }}
                                            />
                                        </div>
                                        <div className="sm:col-span-6">
                                            <Input
                                                placeholder="Approved answer"
                                                value={faq.answer}
                                                onChange={(e) => {
                                                    const next = [...form.ai_faqs];
                                                    next[idx] = { ...faq, answer: e.target.value };
                                                    setForm({ ...form, ai_faqs: next });
                                                }}
                                            />
                                        </div>
                                        <div className="sm:col-span-1 flex justify-end">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                onClick={() => setForm({ ...form, ai_faqs: form.ai_faqs.filter((_, i) => i !== idx) })}
                                            >
                                                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                            </Button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </Card>
            </form>

            <Card title="Test AI Assistant" subtitle="Simulate a customer query against your configured business knowledge">
                <form onSubmit={handleTest} className="flex gap-2 items-end">
                    <div className="flex-1">
                        <Input label="Sample Customer Message" value={testPrompt} onChange={(e) => setTestPrompt(e.target.value)} required />
                    </div>
                    <Button type="submit" loading={testing}>
                        <Send className="h-4 w-4" />
                        Test Reply
                    </Button>
                </form>
                {testReply && (
                    <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 flex items-start gap-2.5">
                        <Bot className="h-4 w-4 text-emerald-700 mt-0.5 shrink-0" />
                        <p className="whitespace-pre-wrap">{testReply}</p>
                    </div>
                )}
            </Card>

            <Card title="AI Response Logs" subtitle="Recent AI queries, status, and token usage">
                {logs.length === 0 ? (
                    <p className="text-xs text-slate-400">No AI responses logged yet.</p>
                ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                        {logs.map((log) => (
                            <div key={log.id} className="py-3 space-y-1">
                                <div className="flex items-center justify-between">
                                    <span className="font-medium text-slate-900">
                                        {log.contact?.name || log.contact?.whatsapp_number || 'Admin Test'} · {log.model}
                                    </span>
                                    <StatusBadge status={log.status === 'success' ? 'completed' : 'failed'} label={log.status} />
                                </div>
                                <p className="text-slate-500">Prompt: {log.prompt_excerpt}</p>
                                <p className="text-slate-800">Reply: {log.response_text}</p>
                                {log.error_message && <p className="text-rose-600">{log.error_message}</p>}
                            </div>
                        ))}
                    </div>
                )}
            </Card>
        </div>
    );
}

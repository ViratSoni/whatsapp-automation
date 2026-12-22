import React from 'react';
import { Trash2, X } from 'lucide-react';
import type { Node } from '@xyflow/react';

export interface WorkflowCredentialItem {
    id: number;
    name: string;
    type: string;
}

const QUICK_VARS = [
    '{{trigger.text}}',
    '{{contact.name}}',
    '{{contact.phone}}',
    '{{contact.company}}',
    '{{variables.last_reply}}',
];

export function NodeInspector({
    node,
    credentials,
    onChange,
    onDelete,
    onClose,
}: {
    node: Node;
    credentials: WorkflowCredentialItem[];
    onChange: (nodeId: string, nextData: Record<string, unknown>) => void;
    onDelete: (nodeId: string) => void;
    onClose: () => void;
}) {
    const data = (node.data || {}) as Record<string, unknown>;
    const type = node.type || '';

    function setField(key: string, value: unknown) {
        onChange(node.id, { ...data, [key]: value });
    }

    function appendVar(field: string, token: string) {
        const current = String(data[field] || '');
        setField(field, current ? `${current} ${token}` : token);
    }

    return (
        <div className="w-80 shrink-0 border-l border-slate-200 bg-white flex flex-col h-full overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{type.replace(/_/g, ' ')}</p>
                    <p className="text-sm font-semibold text-slate-900">Node: {node.id}</p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
                <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Display Label</label>
                    <input
                        type="text"
                        value={String(data.label || '')}
                        onChange={(e) => setField('label', e.target.value)}
                        placeholder="Node label..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                    />
                </div>

                {type === 'trigger_message' && (
                    <>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Match Type</label>
                            <select
                                value={String(data.match || 'any')}
                                onChange={(e) => setField('match', e.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                            >
                                <option value="any">Any incoming message</option>
                                <option value="contains">Contains keyword</option>
                                <option value="exact">Exact match</option>
                                <option value="starts_with">Starts with</option>
                            </select>
                        </div>
                        {String(data.match || 'any') !== 'any' && (
                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1">Keyword</label>
                                <input
                                    type="text"
                                    value={String(data.keyword || '')}
                                    onChange={(e) => setField('keyword', e.target.value)}
                                    placeholder="e.g. order, price, help"
                                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                                />
                            </div>
                        )}
                    </>
                )}

                {type === 'wa_send_text' && (
                    <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Message Text</label>
                        <textarea
                            rows={4}
                            value={String(data.text || '')}
                            onChange={(e) => setField('text', e.target.value)}
                            placeholder="Hi {{contact.name}}, how can we help?"
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                        />
                        <div className="mt-2 flex flex-wrap gap-1">
                            {QUICK_VARS.map((v) => (
                                <button
                                    key={v}
                                    type="button"
                                    onClick={() => appendVar('text', v)}
                                    className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-mono text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer"
                                >
                                    {v}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {type === 'if_condition' && (
                    <>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Left Value</label>
                            <input
                                type="text"
                                value={String(data.left || '')}
                                onChange={(e) => setField('left', e.target.value)}
                                placeholder="{{trigger.text}}"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Operator</label>
                            <select
                                value={String(data.operator || 'contains')}
                                onChange={(e) => setField('operator', e.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                            >
                                <option value="==">Equals (==)</option>
                                <option value="!=">Not equals (!=)</option>
                                <option value="contains">Contains</option>
                                <option value="not_contains">Does not contain</option>
                                <option value="starts_with">Starts with</option>
                                <option value=">">Greater than (&gt;)</option>
                                <option value="<">Less than (&lt;)</option>
                                <option value="exists">Is not empty</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Right Value</label>
                            <input
                                type="text"
                                value={String(data.right || '')}
                                onChange={(e) => setField('right', e.target.value)}
                                placeholder="yes"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                            />
                        </div>
                    </>
                )}

                {type === 'delay' && (
                    <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Delay (seconds)</label>
                        <input
                            type="number"
                            min={1}
                            max={604800}
                            value={Number(data.seconds || 10)}
                            onChange={(e) => setField('seconds', Number(e.target.value))}
                            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                        />
                    </div>
                )}

                {type === 'wait_reply' && (
                    <>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Save Reply As Variable</label>
                            <input
                                type="text"
                                value={String(data.save_as || 'last_reply')}
                                onChange={(e) => setField('save_as', e.target.value)}
                                placeholder="last_reply"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Timeout (seconds, 0 = none)</label>
                            <input
                                type="number"
                                min={0}
                                max={604800}
                                value={Number(data.timeout_seconds ?? 3600)}
                                onChange={(e) => setField('timeout_seconds', Number(e.target.value))}
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                            />
                        </div>
                    </>
                )}

                {type === 'http_request' && (
                    <>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Method</label>
                            <select
                                value={String(data.method || 'GET')}
                                onChange={(e) => setField('method', e.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                            >
                                <option value="GET">GET</option>
                                <option value="POST">POST</option>
                                <option value="PUT">PUT</option>
                                <option value="PATCH">PATCH</option>
                                <option value="DELETE">DELETE</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">URL (HTTPS public only)</label>
                            <input
                                type="text"
                                value={String(data.url || '')}
                                onChange={(e) => setField('url', e.target.value)}
                                placeholder="https://api.example.com/orders/{{contact.phone}}"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Credential (Optional)</label>
                            <select
                                value={String(data.credential_id || '')}
                                onChange={(e) => setField('credential_id', e.target.value ? Number(e.target.value) : null)}
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                            >
                                <option value="">None</option>
                                {credentials.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name} ({c.type})
                                    </option>
                                ))}
                            </select>
                        </div>
                    </>
                )}

                {type === 'ai_reply' && (
                    <>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Prompt / Instruction</label>
                            <textarea
                                rows={3}
                                value={String(data.prompt || '{{trigger.text}}')}
                                onChange={(e) => setField('prompt', e.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                        </div>
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={Boolean(data.send_reply ?? true)}
                                onChange={(e) => setField('send_reply', e.target.checked)}
                            />
                            Send AI response directly on WhatsApp
                        </label>
                    </>
                )}

                {type === 'contact_action' && (
                    <>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Action</label>
                            <select
                                value={String(data.action || 'add_tag')}
                                onChange={(e) => setField('action', e.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                            >
                                <option value="add_tag">Add Tag</option>
                                <option value="remove_tag">Remove Tag</option>
                                <option value="human_takeover">Handover to Human Agent</option>
                            </select>
                        </div>
                        {String(data.action || 'add_tag') !== 'human_takeover' && (
                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1">Tag Name</label>
                                <input
                                    type="text"
                                    value={String(data.tag_name || '')}
                                    onChange={(e) => setField('tag_name', e.target.value)}
                                    placeholder="e.g. vip-lead"
                                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                                />
                            </div>
                        )}
                    </>
                )}

                {type === 'set_variable' && (
                    <>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Variable Key</label>
                            <input
                                type="text"
                                value={String(data.key || '')}
                                onChange={(e) => setField('key', e.target.value)}
                                placeholder="order_status"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Value</label>
                            <input
                                type="text"
                                value={String(data.value || '')}
                                onChange={(e) => setField('value', e.target.value)}
                                placeholder="{{trigger.text}}"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                            />
                        </div>
                    </>
                )}
            </div>

            {!type.startsWith('trigger_') && (
                <div className="p-3 border-t border-slate-200">
                    <button
                        type="button"
                        onClick={() => onDelete(node.id)}
                        className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete Node
                    </button>
                </div>
            )}
        </div>
    );
}

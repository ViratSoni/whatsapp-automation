import React, { useCallback, useEffect, useState } from 'react';
import { addEdge, useEdgesState, useNodesState, type Connection, type Edge, type Node } from '@xyflow/react';
import {
    Activity,
    ArrowLeft,
    KeyRound,
    Play,
    Plus,
    Power,
    Save,
    Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { NodeInspector, type WorkflowCredentialItem } from '@/components/workflow/NodeInspector';
import { WorkflowCanvas } from '@/components/workflow/WorkflowCanvas';
import type { Tenant } from '@/types';

interface WorkflowRecord {
    id: number;
    uuid: string;
    name: string;
    description: string | null;
    is_active: boolean;
    trigger_type: 'message_received' | 'webhook' | 'schedule' | 'tag_added';
    graph_json: { nodes: Node[]; edges: Edge[] };
    version: number;
    executions_count?: number;
    updated_at: string;
}

interface ExecutionLogRecord {
    id: number;
    node_id: string;
    node_type: string;
    status: string;
    output_json: Record<string, unknown> | null;
    error_message: string | null;
    duration_ms: number;
}

interface ExecutionRecord {
    id: number;
    status: string;
    steps_executed: number;
    error_message: string | null;
    created_at: string;
    contact?: { name: string | null; whatsapp_number: string } | null;
    logs?: ExecutionLogRecord[];
}

const PALETTE: Array<{ type: string; label: string; group: string; defaultData: Record<string, unknown> }> = [
    { type: 'wa_send_text', label: 'Send WhatsApp', group: 'WhatsApp', defaultData: { label: 'Send WhatsApp', text: 'Hi {{contact.name}}!' } },
    { type: 'wait_reply', label: 'Wait for Reply', group: 'WhatsApp', defaultData: { label: 'Wait for Reply', save_as: 'last_reply', timeout_seconds: 3600 } },
    { type: 'contact_action', label: 'Tag / Handover', group: 'WhatsApp', defaultData: { label: 'Add Tag', action: 'add_tag', tag_name: 'lead' } },
    { type: 'if_condition', label: 'IF Condition', group: 'Logic', defaultData: { label: 'IF Condition', left: '{{trigger.text}}', operator: 'contains', right: 'yes' } },
    { type: 'delay', label: 'Delay / Wait', group: 'Logic', defaultData: { label: 'Delay', seconds: 10 } },
    { type: 'set_variable', label: 'Set Variable', group: 'Logic', defaultData: { label: 'Set Variable', key: 'stage', value: 'qualified' } },
    { type: 'http_request', label: 'HTTP Request', group: 'Integrations', defaultData: { label: 'HTTP Request', method: 'GET', url: 'https://api.example.com' } },
    { type: 'ai_reply', label: 'AI Assistant', group: 'Integrations', defaultData: { label: 'AI Reply', prompt: '{{trigger.text}}', send_reply: true } },
];

function starterGraph(triggerType: 'message_received' | 'webhook'): { nodes: Node[]; edges: Edge[] } {
    const triggerNode: Node =
        triggerType === 'webhook'
            ? { id: 'n1', type: 'trigger_webhook', position: { x: 60, y: 140 }, data: { label: 'Webhook Trigger' } }
            : { id: 'n1', type: 'trigger_message', position: { x: 60, y: 140 }, data: { label: 'Incoming Message', match: 'contains', keyword: 'hello' } };

    const sendNode: Node = {
        id: 'n2',
        type: 'wa_send_text',
        position: { x: 340, y: 140 },
        data: { label: 'Welcome Reply', text: 'Hi {{contact.name}}, thanks for messaging us!' },
    };

    return {
        nodes: [triggerNode, sendNode],
        edges: [{ id: 'e1-2', source: 'n1', target: 'n2' }],
    };
}

function carRentalPresetGraph(): { nodes: Node[]; edges: Edge[] } {
    return {
        nodes: [
            {
                id: 'n1',
                type: 'trigger_message',
                position: { x: 40, y: 180 },
                data: { label: 'Customer says "rent"', match: 'contains', keyword: 'rent' },
            },
            {
                id: 'n2',
                type: 'wa_send_text',
                position: { x: 300, y: 180 },
                data: {
                    label: 'Welcome & Car Menu',
                    text: 'Hi {{contact.name}}! Welcome to our Car Rental Desk.\nWhich car type do you need?\n1. Hatchback (₹1,500/day)\n2. Sedan (₹2,200/day)\n3. SUV (₹3,500/day)\n\nReply with Hatchback, Sedan, or SUV.',
                },
            },
            {
                id: 'n3',
                type: 'wait_reply',
                position: { x: 580, y: 180 },
                data: { label: 'Wait for Car Type', save_as: 'car_type', timeout_seconds: 1800 },
            },
            {
                id: 'n4',
                type: 'if_condition',
                position: { x: 860, y: 110 },
                data: { label: 'Is SUV?', left: '{{variables.car_type}}', operator: 'contains', right: 'suv' },
            },
            {
                id: 'n5',
                type: 'contact_action',
                position: { x: 1140, y: 40 },
                data: { label: 'Tag SUV Lead', action: 'add_tag', tag_name: 'suv-inquiry' },
            },
            {
                id: 'n6',
                type: 'wa_send_text',
                position: { x: 1410, y: 110 },
                data: {
                    label: 'Ask Pickup Date & City',
                    text: 'Great choice ({{variables.car_type}})! Please reply with your Pickup Date & City (e.g. 25 Dec, Mumbai).',
                },
            },
            {
                id: 'n7',
                type: 'wait_reply',
                position: { x: 1690, y: 110 },
                data: { label: 'Wait for Pickup Info', save_as: 'pickup_details', timeout_seconds: 1800 },
            },
            {
                id: 'n8',
                type: 'wa_send_text',
                position: { x: 1970, y: 110 },
                data: {
                    label: 'Booking Summary',
                    text: 'Thank you {{contact.name}}!\nYour Car Rental Inquiry:\n• Car: {{variables.car_type}}\n• Pickup: {{variables.pickup_details}}\n\nOur manager is checking availability and will confirm shortly.',
                },
            },
            {
                id: 'n10',
                type: 'contact_action',
                position: { x: 2250, y: 110 },
                data: { label: 'Handover to Manager', action: 'human_takeover' },
            },
            {
                id: 'n9',
                type: 'wa_send_text',
                position: { x: 860, y: 300 },
                data: {
                    label: 'Timeout Follow-up',
                    text: 'Looks like you got busy! Text "rent" anytime when you are ready to book a car.',
                },
            },
        ],
        edges: [
            { id: 'e1-2', source: 'n1', target: 'n2' },
            { id: 'e2-3', source: 'n2', target: 'n3' },
            { id: 'e3-4', source: 'n3', sourceHandle: 'reply', target: 'n4' },
            { id: 'e3-9', source: 'n3', sourceHandle: 'timeout', target: 'n9' },
            { id: 'e4-5', source: 'n4', sourceHandle: 'true', target: 'n5' },
            { id: 'e5-6', source: 'n5', target: 'n6' },
            { id: 'e4-6', source: 'n4', sourceHandle: 'false', target: 'n6' },
            { id: 'e6-7', source: 'n6', target: 'n7' },
            { id: 'e7-8', source: 'n7', sourceHandle: 'reply', target: 'n8' },
            { id: 'e8-10', source: 'n8', target: 'n10' },
        ],
    };
}

export function WorkflowsPage({
    activeTenant,
    onTenantUpdated,
}: {
    activeTenant?: Tenant;
    onTenantUpdated?: () => void;
}) {
    const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
    const [credentials, setCredentials] = useState<WorkflowCredentialItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [togglingTenant, setTogglingTenant] = useState(false);

    // Editor state
    const [editing, setEditing] = useState<WorkflowRecord | null>(null);
    const [name, setName] = useState('');
    const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
    const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
    const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    // Executions & Credentials drawers
    const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
    const [showExecutions, setShowExecutions] = useState(false);
    const [showCreds, setShowCreds] = useState(false);
    const [credName, setCredName] = useState('');
    const [credType, setCredType] = useState<'bearer' | 'api_key'>('bearer');
    const [credSecret, setCredSecret] = useState('');

    async function loadAll() {
        setLoading(true);
        try {
            const [wfRes, credRes] = await Promise.all([
                api.get('/workflows'),
                api.get('/workflow-credentials'),
            ]);
            setWorkflows(wfRes.data.data || []);
            setCredentials(credRes.data.data || []);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadAll();
    }, []);

    async function handleToggleTenantWorkflows() {
        if (!activeTenant) return;
        setTogglingTenant(true);
        try {
            await api.put(`/tenants/${activeTenant.id}`, {
                workflows_enabled: !activeTenant.workflows_enabled,
            });
            onTenantUpdated?.();
        } finally {
            setTogglingTenant(false);
        }
    }

    async function handleCreate(triggerType: 'message_received' | 'webhook') {
        const graph = starterGraph(triggerType);
        const res = await api.post('/workflows', {
            name: triggerType === 'webhook' ? 'New Webhook Workflow' : 'New WhatsApp Workflow',
            trigger_type: triggerType,
            is_active: false,
            graph_json: graph,
        });
        const created: WorkflowRecord = res.data.data;
        setWorkflows((prev) => [created, ...prev]);
        openEditor(created);
    }

    async function handleCreateCarRentalPreset() {
        const res = await api.post('/workflows', {
            name: 'Car Rental Booking & Inquiry Flow',
            description: 'Collects car type, tags SUV leads, captures pickup date/city, sends summary, and hands over to human manager.',
            trigger_type: 'message_received',
            is_active: true,
            graph_json: carRentalPresetGraph(),
        });
        const created: WorkflowRecord = res.data.data;
        setWorkflows((prev) => [created, ...prev]);
        openEditor(created);
    }

    function openEditor(wf: WorkflowRecord) {
        setEditing(wf);
        setName(wf.name);
        setNodes(wf.graph_json?.nodes || []);
        setEdges(wf.graph_json?.edges || []);
        setSelectedNodeId(null);
        setShowExecutions(false);
        setNotice(null);
    }

    const onConnect = useCallback((connection: Connection) => {
        setEdges((eds) => addEdge(connection, eds));
    }, [setEdges]);

    function addNodeFromPalette(item: (typeof PALETTE)[number]) {
        const id = `n_${Date.now().toString(36)}`;
        const nextNode: Node = {
            id,
            type: item.type,
            position: { x: 260 + Math.round(Math.random() * 140), y: 120 + Math.round(Math.random() * 140) },
            data: { ...item.defaultData },
        };
        setNodes((prev) => [...prev, nextNode]);
        setSelectedNodeId(id);
    }

    function updateNodeData(nodeId: string, nextData: Record<string, unknown>) {
        setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, data: nextData } : n)));
    }

    function deleteNode(nodeId: string) {
        setNodes((prev) => prev.filter((n) => n.id !== nodeId));
        setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
        setSelectedNodeId(null);
    }

    async function handleSave() {
        if (!editing) return;
        setSaving(true);
        setNotice(null);
        try {
            const cleanNodes = nodes.map((n) => {
                const { _execStatus, ...rest } = (n.data || {}) as Record<string, unknown>;
                return { ...n, data: rest };
            });
            const res = await api.put(`/workflows/${editing.id}`, {
                name,
                graph_json: { nodes: cleanNodes, edges },
            });
            setEditing(res.data.data);
            setNotice('Workflow saved.');
            loadAll();
        } finally {
            setSaving(false);
        }
    }

    async function handleToggleActive(wf: WorkflowRecord) {
        const res = await api.post(`/workflows/${wf.id}/toggle`);
        const updated: WorkflowRecord = res.data.data;
        setWorkflows((prev) => prev.map((w) => (w.id === updated.id ? { ...w, is_active: updated.is_active } : w)));
        if (editing?.id === updated.id) {
            setEditing(updated);
        }
    }

    async function handleTestRun() {
        if (!editing) return;
        setNotice('Running test execution...');
        await api.post(`/workflows/${editing.id}/test`, { text: 'hello test' });
        await loadExecutions(editing.id);
        setShowExecutions(true);
        setNotice('Test execution finished. Select a run to inspect node statuses.');
    }

    async function loadExecutions(workflowId: number) {
        const res = await api.get(`/workflows/${workflowId}/executions`);
        setExecutions(res.data.data || []);
    }

    async function inspectExecution(execId: number) {
        const res = await api.get(`/workflow-executions/${execId}/logs`);
        const exec: ExecutionRecord = res.data.data;
        const statusMap = new Map<string, string>();
        for (const log of exec.logs || []) {
            statusMap.set(log.node_id, log.status);
        }
        setNodes((prev) =>
            prev.map((n) => ({
                ...n,
                data: {
                    ...(n.data || {}),
                    _execStatus: statusMap.get(n.id),
                },
            }))
        );
    }

    async function handleAddCredential(e: React.FormEvent) {
        e.preventDefault();
        if (!credName.trim() || !credSecret.trim()) return;
        const data = credType === 'bearer' ? { token: credSecret } : { key: credSecret, header: 'X-API-Key' };
        await api.post('/workflow-credentials', { name: credName, type: credType, data });
        setCredName('');
        setCredSecret('');
        const res = await api.get('/workflow-credentials');
        setCredentials(res.data.data || []);
    }

    const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

    if (editing) {
        return (
            <div className="flex flex-col h-[calc(100vh-7.5rem)] rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200 bg-white">
                    <div className="flex items-center gap-3 min-w-0">
                        <button
                            type="button"
                            onClick={() => setEditing(null)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                            <ArrowLeft className="h-4 w-4" />
                        </button>
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="text-sm font-semibold text-slate-900 border border-transparent hover:border-slate-200 focus:border-emerald-500 rounded-md px-2 py-1 focus:outline-none"
                        />
                        {editing.trigger_type === 'webhook' && (
                            <span className="hidden md:inline text-[11px] font-mono bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">
                                POST /api/v1/workflows/{editing.uuid}/trigger
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        {notice && <span className="text-xs text-emerald-700">{notice}</span>}
                        <button
                            type="button"
                            onClick={() => {
                                setShowExecutions((v) => !v);
                                if (!showExecutions) loadExecutions(editing.id);
                            }}
                            className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                            <Activity className="h-3.5 w-3.5" />
                            Runs
                        </button>
                        <button
                            type="button"
                            onClick={handleTestRun}
                            className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                            <Play className="h-3.5 w-3.5" />
                            Test
                        </button>
                        <button
                            type="button"
                            onClick={() => handleToggleActive(editing)}
                            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                                editing.is_active
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                        >
                            <Power className="h-3.5 w-3.5" />
                            {editing.is_active ? 'Active' : 'Paused'}
                        </button>
                        <button
                            type="button"
                            disabled={saving}
                            onClick={handleSave}
                            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                        >
                            <Save className="h-3.5 w-3.5" />
                            {saving ? 'Saving...' : 'Save'}
                        </button>
                    </div>
                </div>

                <div className="flex flex-1 min-h-0">
                    {/* Left Node Palette */}
                    <div className="w-52 shrink-0 border-r border-slate-200 bg-white p-3 overflow-y-auto space-y-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Add Nodes</p>
                        {PALETTE.map((item) => (
                            <button
                                key={item.type}
                                type="button"
                                onClick={() => addNodeFromPalette(item)}
                                className="w-full flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/40 cursor-pointer"
                            >
                                <span>{item.label}</span>
                                <Plus className="h-3.5 w-3.5 text-slate-400" />
                            </button>
                        ))}
                    </div>

                    {/* Center Canvas */}
                    <WorkflowCanvas
                        nodes={nodes}
                        edges={edges}
                        onNodesChange={onNodesChange}
                        onEdgesChange={onEdgesChange}
                        onConnect={onConnect}
                        onSelectNode={(n) => setSelectedNodeId(n?.id || null)}
                    />

                    {/* Right Inspector or Execution History */}
                    {selectedNode ? (
                        <NodeInspector
                            node={selectedNode}
                            credentials={credentials}
                            onChange={updateNodeData}
                            onDelete={deleteNode}
                            onClose={() => setSelectedNodeId(null)}
                        />
                    ) : showExecutions ? (
                        <div className="w-80 shrink-0 border-l border-slate-200 bg-white p-4 overflow-y-auto space-y-3">
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Recent Executions</p>
                            {executions.length === 0 && <p className="text-xs text-slate-400">No executions yet.</p>}
                            {executions.map((ex) => (
                                <button
                                    key={ex.id}
                                    type="button"
                                    onClick={() => inspectExecution(ex.id)}
                                    className="w-full text-left rounded-lg border border-slate-200 p-2.5 hover:border-emerald-400 cursor-pointer"
                                >
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="font-semibold text-slate-800">Run #{ex.id}</span>
                                        <span
                                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                                ex.status === 'completed'
                                                    ? 'bg-emerald-100 text-emerald-700'
                                                    : ex.status === 'failed'
                                                    ? 'bg-rose-100 text-rose-700'
                                                    : 'bg-amber-100 text-amber-700'
                                            }`}
                                        >
                                            {ex.status}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-[11px] text-slate-500">
                                        Steps: {ex.steps_executed} • {new Date(ex.created_at).toLocaleString()}
                                    </p>
                                    {ex.error_message && (
                                        <p className="mt-1 text-[11px] text-rose-600 truncate">{ex.error_message}</p>
                                    )}
                                </button>
                            ))}
                        </div>
                    ) : null}
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Per-Tenant Opt-in Banner */}
            {activeTenant && (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
                    <div>
                        <p className="text-sm font-semibold text-slate-900">
                            Visual Workflows for {activeTenant.name}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {activeTenant.workflows_enabled
                                ? 'Enabled for this customer. Matching visual workflows run first; legacy Automations remain as fallback.'
                                : 'Disabled for this customer (default). Legacy Automations run unchanged until you enable this toggle.'}
                        </p>
                    </div>
                    <button
                        type="button"
                        disabled={togglingTenant}
                        onClick={handleToggleTenantWorkflows}
                        className={`rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer ${
                            activeTenant.workflows_enabled
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                    >
                        {togglingTenant
                            ? 'Updating...'
                            : activeTenant.workflows_enabled
                            ? 'Workflows Enabled (Click to Disable)'
                            : 'Enable Workflows for This Customer'}
                    </button>
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-semibold text-slate-900">Visual Workflows (n8n-Style)</h2>
                    <p className="text-xs text-slate-500">Build branching WhatsApp flows with Wait-for-Reply, Delays, HTTP Requests, and AI.</p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setShowCreds((v) => !v)}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                        <KeyRound className="h-3.5 w-3.5" />
                        Credentials ({credentials.length})
                    </button>
                    <button
                        type="button"
                        onClick={handleCreateCarRentalPreset}
                        className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    >
                        <Plus className="h-3.5 w-3.5" />
                        Car Rental Preset
                    </button>
                    <button
                        type="button"
                        onClick={() => handleCreate('webhook')}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                        <Plus className="h-3.5 w-3.5" />
                        Webhook Flow
                    </button>
                    <button
                        type="button"
                        onClick={() => handleCreate('message_received')}
                        className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                        <Plus className="h-3.5 w-3.5" />
                        New WhatsApp Flow
                    </button>
                </div>
            </div>

            {showCreds && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Encrypted HTTP Credentials</p>
                    <form onSubmit={handleAddCredential} className="flex flex-wrap gap-2">
                        <input
                            type="text"
                            value={credName}
                            onChange={(e) => setCredName(e.target.value)}
                            placeholder="Credential name (e.g. Shopify API)"
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <select
                            value={credType}
                            onChange={(e) => setCredType(e.target.value as 'bearer' | 'api_key')}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        >
                            <option value="bearer">Bearer Token</option>
                            <option value="api_key">API Key Header</option>
                        </select>
                        <input
                            type="password"
                            value={credSecret}
                            onChange={(e) => setCredSecret(e.target.value)}
                            placeholder="Secret token / key"
                            className="flex-1 min-w-[180px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <button
                            type="submit"
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                        >
                            Save Credential
                        </button>
                    </form>
                </div>
            )}

            {loading ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                    Loading workflows...
                </div>
            ) : workflows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
                    <p className="text-sm font-medium text-slate-700">No visual workflows yet</p>
                    <p className="mt-1 text-xs text-slate-500">Create your first drag-and-drop WhatsApp or Webhook workflow.</p>
                </div>
            ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {workflows.map((wf) => (
                        <div
                            key={wf.id}
                            className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3 hover:border-emerald-300 transition-colors"
                        >
                            <div>
                                <div className="flex items-start justify-between gap-2">
                                    <h3 className="text-sm font-semibold text-slate-900">{wf.name}</h3>
                                    <span
                                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                            wf.is_active
                                                ? 'bg-emerald-100 text-emerald-700'
                                                : 'bg-slate-100 text-slate-600'
                                        }`}
                                    >
                                        {wf.is_active ? 'Active' : 'Paused'}
                                    </span>
                                </div>
                                <p className="mt-1 text-xs text-slate-500">
                                    Trigger: {wf.trigger_type} • Nodes: {wf.graph_json?.nodes?.length || 0} • Runs: {wf.executions_count || 0}
                                </p>
                            </div>
                            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => openEditor(wf)}
                                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                                >
                                    Open Builder →
                                </button>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => handleToggleActive(wf)}
                                        className="rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                                        title="Toggle Active"
                                    >
                                        <Power className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            await api.delete(`/workflows/${wf.id}`);
                                            loadAll();
                                        }}
                                        className="rounded-md p-1 text-rose-500 hover:bg-rose-50 cursor-pointer"
                                        title="Delete"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

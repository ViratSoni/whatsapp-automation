import React, { useCallback, useEffect, useState } from 'react';
import { addEdge, useEdgesState, useNodesState, type Connection, type Edge, type Node } from '@xyflow/react';
import {
    Activity,
    AlertTriangle,
    ArrowLeft,
    CheckCircle2,
    KeyRound,
    Play,
    Plus,
    Power,
    RefreshCw,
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
    input_json: Record<string, unknown> | null;
    output_json: Record<string, unknown> | null;
    error_message: string | null;
    duration_ms: number;
}

interface ExecutionRecord {
    id: number;
    status: string;
    current_node_id?: string | null;
    steps_executed: number;
    error_message: string | null;
    created_at: string;
    contact?: { name: string | null; whatsapp_number: string } | null;
    logs?: ExecutionLogRecord[];
}

interface WorkflowDiagnostics {
    tenant_id: number | null;
    tenant_name: string | null;
    workflows_enabled: boolean;
    automation_enabled: boolean;
    whatsapp: {
        status: string;
        service_reachable: boolean;
        phone_number: string | null;
        last_error: string | null;
    };
    queue: {
        connection: string;
        pending_jobs: number;
        oldest_pending_seconds: number | null;
    };
    stuck_running_count: number;
    recent_failed_executions: Array<{
        id: number;
        workflow_id: number;
        status: string;
        current_node_id: string | null;
        error_message: string | null;
        created_at: string;
        workflow?: { id: number; name: string } | null;
    }>;
    recent_failed_jobs: Array<{
        id: number;
        uuid: string;
        queue: string;
        error: string;
        failed_at: string;
    }>;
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

    // Executions, Diagnostics & Credentials drawers
    const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
    const [selectedExecution, setSelectedExecution] = useState<ExecutionRecord | null>(null);
    const [showExecutions, setShowExecutions] = useState(false);
    const [diagnostics, setDiagnostics] = useState<WorkflowDiagnostics | null>(null);
    const [diagLoading, setDiagLoading] = useState(false);
    const [showCreds, setShowCreds] = useState(false);
    const [credName, setCredName] = useState('');
    const [credType, setCredType] = useState<'bearer' | 'api_key'>('bearer');
    const [credSecret, setCredSecret] = useState('');

    async function loadDiagnostics() {
        setDiagLoading(true);
        try {
            const res = await api.get('/workflows/diagnostics');
            setDiagnostics(res.data.data || null);
        } catch {
            // Diagnostics are advisory; avoid blocking page load.
        } finally {
            setDiagLoading(false);
        }
    }

    async function loadAll() {
        setLoading(true);
        try {
            const [wfRes, credRes, diagRes] = await Promise.all([
                api.get('/workflows'),
                api.get('/workflow-credentials'),
                api.get('/workflows/diagnostics').catch(() => ({ data: { data: null } })),
            ]);
            setWorkflows(wfRes.data.data || []);
            setCredentials(credRes.data.data || []);
            setDiagnostics(diagRes.data.data || null);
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
            await loadDiagnostics();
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
        setSelectedExecution(null);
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
        } catch (err: unknown) {
            const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to save workflow.';
            setNotice(`Error: ${msg}`);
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
        setNotice('Triggering test execution...');
        try {
            const testRes = await api.post(`/workflows/${editing.id}/test`, { text: 'hello test' });
            const created: ExecutionRecord | undefined = testRes.data.data;
            setSelectedNodeId(null);
            setShowExecutions(true);

            let latestExec = created || null;
            if (created?.id) {
                for (let attempt = 0; attempt < 4; attempt += 1) {
                    latestExec = await inspectExecution(created.id);
                    if (latestExec && latestExec.status !== 'running') {
                        break;
                    }
                    await new Promise((resolve) => setTimeout(resolve, 750));
                }
            }

            await Promise.all([loadExecutions(editing.id), loadDiagnostics()]);

            if (!latestExec) {
                setNotice('Test triggered.');
            } else if (latestExec.status === 'failed') {
                setNotice(`Run #${latestExec.id} failed: ${latestExec.error_message || 'See execution logs.'}`);
            } else if (latestExec.status === 'running') {
                setNotice(`Run #${latestExec.id} queued (status: running). Verify cPanel queue:work cron if it stays queued.`);
            } else {
                setNotice(`Run #${latestExec.id} ${latestExec.status} (${latestExec.steps_executed} step(s)).`);
            }
        } catch (err: unknown) {
            const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Test execution failed.';
            setNotice(`Error: ${msg}`);
        }
    }

    async function loadExecutions(workflowId: number) {
        const res = await api.get(`/workflows/${workflowId}/executions`);
        setExecutions(res.data.data || []);
    }

    async function inspectExecution(execId: number): Promise<ExecutionRecord> {
        const res = await api.get(`/workflow-executions/${execId}/logs`);
        const exec: ExecutionRecord = res.data.data;
        setSelectedExecution(exec);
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
        return exec;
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
                        {notice && (
                            <span
                                className={`max-w-xs truncate text-xs font-medium ${
                                    notice.startsWith('Error:') || notice.includes('failed:')
                                        ? 'text-rose-600'
                                        : notice.includes('queued')
                                        ? 'text-amber-700'
                                        : 'text-emerald-700'
                                }`}
                                title={notice}
                            >
                                {notice}
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={() => {
                                const next = !showExecutions;
                                setShowExecutions(next);
                                if (next) {
                                    setSelectedNodeId(null);
                                    loadExecutions(editing.id);
                                    loadDiagnostics();
                                }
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
                        <div className="w-96 shrink-0 border-l border-slate-200 bg-white p-4 overflow-y-auto space-y-3">
                            <div className="flex items-center justify-between">
                                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Recent Executions</p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        loadExecutions(editing.id);
                                        if (selectedExecution) inspectExecution(selectedExecution.id);
                                        loadDiagnostics();
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                                >
                                    <RefreshCw className="h-3 w-3" />
                                    Refresh
                                </button>
                            </div>

                            {diagnostics && !diagnostics.workflows_enabled && (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                                    Visual Workflows are disabled for this customer. Enable the toggle on the Workflows page for real incoming WhatsApp messages to trigger this flow.
                                </div>
                            )}

                            {diagnostics && diagnostics.queue.connection === 'database' && diagnostics.queue.pending_jobs > 0 && (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                                    <strong>{diagnostics.queue.pending_jobs} job(s) pending</strong> in database queue
                                    {diagnostics.queue.oldest_pending_seconds !== null ? ` (oldest ${diagnostics.queue.oldest_pending_seconds}s)` : ''}. On cPanel, confirm your <code>queue:work --stop-when-empty</code> cron is running.
                                </div>
                            )}

                            {executions.length === 0 && <p className="text-xs text-slate-400">No executions yet.</p>}
                            <div className="space-y-2">
                                {executions.map((ex) => (
                                    <button
                                        key={ex.id}
                                        type="button"
                                        onClick={() => inspectExecution(ex.id)}
                                        className={`w-full text-left rounded-lg border p-2.5 cursor-pointer transition-colors ${
                                            selectedExecution?.id === ex.id
                                                ? 'border-emerald-500 bg-emerald-50/40'
                                                : 'border-slate-200 hover:border-emerald-400'
                                        }`}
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
                                            <p className="mt-1 text-[11px] text-rose-600 line-clamp-2 break-words">{ex.error_message}</p>
                                        )}
                                    </button>
                                ))}
                            </div>

                            {selectedExecution && (
                                <div className="mt-3 pt-3 border-t border-slate-200 space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <p className="text-xs font-semibold text-slate-800">
                                            Run #{selectedExecution.id} Step Logs
                                        </p>
                                        <span className="text-[11px] text-slate-500">{selectedExecution.status}</span>
                                    </div>

                                    {selectedExecution.error_message && (
                                        <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800 break-words">
                                            <p className="font-semibold">Execution Error:</p>
                                            <p className="mt-0.5 whitespace-pre-wrap">{selectedExecution.error_message}</p>
                                        </div>
                                    )}

                                    {selectedExecution.status === 'running' && (selectedExecution.logs?.length || 0) === 0 && (
                                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                                            No node steps recorded yet. This job is waiting in the Laravel queue (`{diagnostics?.queue.connection || 'database'}`). Click Refresh in a moment or verify your cPanel queue worker cron.
                                        </div>
                                    )}

                                    {(selectedExecution.logs || []).map((log) => (
                                        <div
                                            key={log.id}
                                            className={`rounded-lg border p-2 text-[11px] space-y-1 ${
                                                log.status === 'failed'
                                                    ? 'border-rose-200 bg-rose-50/60'
                                                    : 'border-slate-200 bg-slate-50/60'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono font-semibold text-slate-800 truncate">
                                                    {log.node_id} ({log.node_type})
                                                </span>
                                                <span
                                                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                                        log.status === 'failed'
                                                            ? 'bg-rose-100 text-rose-700'
                                                            : 'bg-emerald-100 text-emerald-700'
                                                    }`}
                                                >
                                                    {log.status} • {log.duration_ms}ms
                                                </span>
                                            </div>
                                            {log.error_message && (
                                                <p className="text-rose-700 whitespace-pre-wrap break-words font-medium">
                                                    {log.error_message}
                                                </p>
                                            )}
                                            {log.input_json && (
                                                <details className="text-slate-600">
                                                    <summary className="cursor-pointer font-medium hover:text-slate-900">Input</summary>
                                                    <pre className="mt-1 max-h-32 overflow-auto rounded bg-white p-1.5 text-[10px] border border-slate-200">
                                                        {JSON.stringify(log.input_json, null, 2)}
                                                    </pre>
                                                </details>
                                            )}
                                            {log.output_json && (
                                                <details className="text-slate-600">
                                                    <summary className="cursor-pointer font-medium hover:text-slate-900">Output</summary>
                                                    <pre className="mt-1 max-h-32 overflow-auto rounded bg-white p-1.5 text-[10px] border border-slate-200">
                                                        {JSON.stringify(log.output_json, null, 2)}
                                                    </pre>
                                                </details>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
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

            {/* Live Workflow Health & Error Visibility Panel */}
            {diagnostics && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Activity className="h-4 w-4 text-slate-600" />
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                                Execution Health & Queue Diagnostics
                            </p>
                        </div>
                        <button
                            type="button"
                            disabled={diagLoading}
                            onClick={loadDiagnostics}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                            <RefreshCw className={`h-3 w-3 ${diagLoading ? 'animate-spin' : ''}`} />
                            Refresh
                        </button>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-lg border border-slate-200 px-3 py-2">
                            <p className="text-[11px] text-slate-500">Customer Workflows</p>
                            <p className={`mt-0.5 flex items-center gap-1.5 text-xs font-semibold ${diagnostics.workflows_enabled ? 'text-emerald-700' : 'text-amber-700'}`}>
                                {diagnostics.workflows_enabled ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                                {diagnostics.workflows_enabled ? 'Enabled' : 'Disabled (using legacy rules)'}
                            </p>
                        </div>

                        <div className="rounded-lg border border-slate-200 px-3 py-2">
                            <p className="text-[11px] text-slate-500">Global Automation Setting</p>
                            <p className={`mt-0.5 flex items-center gap-1.5 text-xs font-semibold ${diagnostics.automation_enabled ? 'text-emerald-700' : 'text-rose-700'}`}>
                                {diagnostics.automation_enabled ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                                {diagnostics.automation_enabled ? 'Active' : 'Paused in Settings'}
                            </p>
                        </div>

                        <div className="rounded-lg border border-slate-200 px-3 py-2">
                            <p className="text-[11px] text-slate-500">WhatsApp Service & Session</p>
                            <p
                                className={`mt-0.5 flex items-center gap-1.5 text-xs font-semibold ${
                                    diagnostics.whatsapp.service_reachable && diagnostics.whatsapp.status === 'connected'
                                        ? 'text-emerald-700'
                                        : 'text-rose-700'
                                }`}
                            >
                                {diagnostics.whatsapp.service_reachable && diagnostics.whatsapp.status === 'connected' ? (
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                ) : (
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                )}
                                {!diagnostics.whatsapp.service_reachable
                                    ? 'Node service unreachable'
                                    : diagnostics.whatsapp.status}
                            </p>
                            {diagnostics.whatsapp.last_error && (
                                <p className="mt-0.5 text-[10px] text-rose-600 break-words">{diagnostics.whatsapp.last_error}</p>
                            )}
                        </div>

                        <div className="rounded-lg border border-slate-200 px-3 py-2">
                            <p className="text-[11px] text-slate-500">Queue Worker ({diagnostics.queue.connection})</p>
                            <p
                                className={`mt-0.5 flex items-center gap-1.5 text-xs font-semibold ${
                                    diagnostics.queue.pending_jobs === 0 && diagnostics.stuck_running_count === 0
                                        ? 'text-emerald-700'
                                        : 'text-amber-700'
                                }`}
                            >
                                {diagnostics.queue.pending_jobs === 0 && diagnostics.stuck_running_count === 0 ? (
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                ) : (
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                )}
                                {diagnostics.queue.pending_jobs} pending job(s)
                            </p>
                            {(diagnostics.queue.pending_jobs > 0 || diagnostics.stuck_running_count > 0) && (
                                <p className="mt-0.5 text-[10px] text-amber-700">
                                    {diagnostics.stuck_running_count > 0
                                        ? `${diagnostics.stuck_running_count} run(s) stuck in running >30s. `
                                        : ''}
                                    Check cPanel <code>queue:work --stop-when-empty</code> cron.
                                </p>
                            )}
                        </div>
                    </div>

                    {(diagnostics.recent_failed_executions.length > 0 || diagnostics.recent_failed_jobs.length > 0) && (
                        <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 space-y-2">
                            <p className="text-xs font-semibold text-rose-800">Recent Workflow Errors</p>
                            {diagnostics.recent_failed_executions.map((ex) => (
                                <div key={`fe-${ex.id}`} className="text-[11px] text-rose-700 break-words">
                                    <span className="font-semibold">
                                        {ex.workflow?.name || `Workflow #${ex.workflow_id}`} (Run #{ex.id}
                                        {ex.current_node_id ? ` at node ${ex.current_node_id}` : ''}):
                                    </span>{' '}
                                    {ex.error_message || 'Unknown workflow error'}
                                </div>
                            ))}
                            {diagnostics.recent_failed_jobs.map((job) => (
                                <div key={`fj-${job.id}`} className="text-[11px] text-rose-700 break-words">
                                    <span className="font-semibold">Queue Job Failed ({job.failed_at}):</span> {job.error}
                                </div>
                            ))}
                        </div>
                    )}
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

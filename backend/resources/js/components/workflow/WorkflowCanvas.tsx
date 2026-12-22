import React, { useMemo } from 'react';
import {
    Background,
    Controls,
    Handle,
    MiniMap,
    Position,
    ReactFlow,
    type Connection,
    type Edge,
    type Node,
    type NodeProps,
    type OnEdgesChange,
    type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
    Bot,
    Clock,
    GitBranch,
    Globe,
    MessageSquare,
    MessageSquareMore,
    Tag,
    Variable,
    Webhook,
    Zap,
} from 'lucide-react';

const NODE_META: Record<string, { title: string; color: string; icon: React.ComponentType<{ className?: string }> }> = {
    trigger_message: { title: 'WhatsApp Trigger', color: 'border-emerald-500 bg-emerald-50/70', icon: Zap },
    trigger_webhook: { title: 'Webhook Trigger', color: 'border-indigo-500 bg-indigo-50/70', icon: Webhook },
    wa_send_text: { title: 'Send WhatsApp', color: 'border-teal-500 bg-white', icon: MessageSquare },
    if_condition: { title: 'IF Condition', color: 'border-amber-500 bg-white', icon: GitBranch },
    delay: { title: 'Delay / Wait', color: 'border-sky-500 bg-white', icon: Clock },
    wait_reply: { title: 'Wait for Reply', color: 'border-violet-500 bg-white', icon: MessageSquareMore },
    http_request: { title: 'HTTP Request', color: 'border-blue-500 bg-white', icon: Globe },
    ai_reply: { title: 'AI Assistant', color: 'border-fuchsia-500 bg-white', icon: Bot },
    contact_action: { title: 'Contact / Handover', color: 'border-slate-500 bg-white', icon: Tag },
    set_variable: { title: 'Set Variable', color: 'border-slate-400 bg-white', icon: Variable },
};

function WorkflowNodeCard({ id, type, data, selected }: NodeProps) {
    const meta = NODE_META[type || 'wa_send_text'] || NODE_META.wa_send_text;
    const Icon = meta.icon;
    const d = (data || {}) as Record<string, unknown>;
    const execStatus = d._execStatus as string | undefined;

    const isTrigger = (type || '').startsWith('trigger_');
    const isIf = type === 'if_condition';
    const isWaitReply = type === 'wait_reply';

    return (
        <div
            className={`min-w-[190px] max-w-[230px] rounded-xl border-2 px-3 py-2.5 shadow-sm transition-all ${meta.color} ${
                selected ? 'ring-2 ring-emerald-500/40' : ''
            }`}
        >
            {!isTrigger && <Handle type="target" position={Position.Left} className="!h-3 !w-3 !bg-slate-400" />}

            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                    <Icon className="h-4 w-4 shrink-0 text-slate-700" />
                    <span className="text-xs font-semibold text-slate-900 truncate">
                        {String(d.label || meta.title)}
                    </span>
                </div>
                {execStatus && (
                    <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                            execStatus === 'success'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                        }`}
                    >
                        {execStatus}
                    </span>
                )}
            </div>

            <p className="mt-1 text-[11px] text-slate-500 truncate">
                {type === 'wa_send_text' && String(d.text || 'Configure message...')}
                {type === 'trigger_message' && `Match: ${String(d.match || 'any')} ${String(d.keyword || '')}`}
                {type === 'trigger_webhook' && 'Inbound POST trigger'}
                {type === 'if_condition' && `${String(d.left || '...')} ${String(d.operator || '==')} ${String(d.right || '...')}`}
                {type === 'delay' && `Wait ${String(d.seconds || 10)}s`}
                {type === 'wait_reply' && `Save as {{variables.${String(d.save_as || 'last_reply')}}}`}
                {type === 'http_request' && `${String(d.method || 'GET')} ${String(d.url || 'https://...')}`}
                {type === 'ai_reply' && 'Generate AI reply'}
                {type === 'contact_action' && `${String(d.action || 'add_tag')} ${String(d.tag_name || '')}`}
                {type === 'set_variable' && `${String(d.key || 'var')} = ${String(d.value || '...')}`}
            </p>

            {isIf ? (
                <>
                    <Handle
                        type="source"
                        position={Position.Right}
                        id="true"
                        style={{ top: '32%' }}
                        className="!h-3 !w-3 !bg-emerald-500"
                    />
                    <Handle
                        type="source"
                        position={Position.Right}
                        id="false"
                        style={{ top: '72%' }}
                        className="!h-3 !w-3 !bg-rose-500"
                    />
                </>
            ) : isWaitReply ? (
                <>
                    <Handle
                        type="source"
                        position={Position.Right}
                        id="reply"
                        style={{ top: '32%' }}
                        className="!h-3 !w-3 !bg-violet-500"
                    />
                    <Handle
                        type="source"
                        position={Position.Right}
                        id="timeout"
                        style={{ top: '72%' }}
                        className="!h-3 !w-3 !bg-amber-500"
                    />
                </>
            ) : (
                <Handle type="source" position={Position.Right} className="!h-3 !w-3 !bg-emerald-500" />
            )}
            <span className="sr-only">{id}</span>
        </div>
    );
}

export function WorkflowCanvas({
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    onSelectNode,
}: {
    nodes: Node[];
    edges: Edge[];
    onNodesChange: OnNodesChange;
    onEdgesChange: OnEdgesChange;
    onConnect: (connection: Connection) => void;
    onSelectNode: (node: Node | null) => void;
}) {
    const nodeTypes = useMemo(
        () => ({
            trigger_message: WorkflowNodeCard,
            trigger_webhook: WorkflowNodeCard,
            wa_send_text: WorkflowNodeCard,
            if_condition: WorkflowNodeCard,
            delay: WorkflowNodeCard,
            wait_reply: WorkflowNodeCard,
            http_request: WorkflowNodeCard,
            ai_reply: WorkflowNodeCard,
            contact_action: WorkflowNodeCard,
            set_variable: WorkflowNodeCard,
        }),
        []
    );

    return (
        <div className="flex-1 h-full bg-slate-50">
            <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onNodeClick={(_, node) => onSelectNode(node)}
                onPaneClick={() => onSelectNode(null)}
                fitView
            >
                <Background gap={16} size={1} color="#cbd5e1" />
                <Controls />
                <MiniMap zoomable pannable />
            </ReactFlow>
        </div>
    );
}

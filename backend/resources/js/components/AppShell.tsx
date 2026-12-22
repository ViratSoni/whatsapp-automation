import React, { useState } from 'react';
import {
    BarChart3,
    Bot,
    Building2,
    FileText,
    Inbox,
    KeyRound,
    LayoutDashboard,
    LogOut,
    Megaphone,
    Menu,
    MessageSquare,
    QrCode,
    Settings,
    User as UserIcon,
    Users,
    Workflow,
    X,
} from 'lucide-react';
import { StatusBadge } from '@/components/ui';
import { Tenant, User, WhatsAppConnectionStatus } from '@/types';

export type NavRoute =
    | 'dashboard'
    | 'tenants'
    | 'connection'
    | 'inbox'
    | 'contacts'
    | 'templates'
    | 'automations'
    | 'workflows'
    | 'campaigns'
    | 'ai'
    | 'reports'
    | 'settings'
    | 'profile';

const NAV_ITEMS: Array<{ id: NavRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'tenants', label: 'Customers & API', icon: KeyRound },
    { id: 'connection', label: 'WhatsApp Connection', icon: QrCode },
    { id: 'inbox', label: 'Inbox', icon: Inbox },
    { id: 'contacts', label: 'Contacts', icon: Users },
    { id: 'templates', label: 'Templates', icon: FileText },
    { id: 'automations', label: 'Automations', icon: Workflow },
    { id: 'workflows', label: 'Visual Workflows', icon: Workflow },
    { id: 'campaigns', label: 'Campaigns', icon: Megaphone },
    { id: 'ai', label: 'AI Assistant', icon: Bot },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({
    activeRoute,
    onNavigate,
    user,
    tenants,
    activeTenantId,
    onTenantChange,
    whatsappStatus,
    onLogout,
    children,
}: {
    activeRoute: NavRoute;
    onNavigate: (route: NavRoute) => void;
    user: User;
    tenants: Tenant[];
    activeTenantId: number;
    onTenantChange: (tenantId: number) => void;
    whatsappStatus: WhatsAppConnectionStatus | null;
    onLogout: () => void;
    children: React.ReactNode;
}) {
    const [mobileOpen, setMobileOpen] = useState(false);

    const activeLabel = NAV_ITEMS.find((i) => i.id === activeRoute)?.label || (activeRoute === 'profile' ? 'Profile' : 'Dashboard');

    const sidebarContent = (
        <div className="flex h-full flex-col bg-slate-950 text-slate-300 w-64">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80">
                <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                        <MessageSquare className="h-4 w-4" />
                    </div>
                    <div>
                        <p className="text-sm font-semibold text-white leading-tight">WA Automation</p>
                        <p className="text-[11px] text-slate-400">SaaS Master Console</p>
                    </div>
                </div>
                <button
                    type="button"
                    className="lg:hidden text-slate-400 hover:text-white"
                    onClick={() => setMobileOpen(false)}
                >
                    <X className="h-5 w-5" />
                </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
                {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = activeRoute === item.id;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                                onNavigate(item.id);
                                setMobileOpen(false);
                            }}
                            className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                                active
                                    ? 'bg-emerald-600/15 text-emerald-400 border border-emerald-500/20'
                                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                            }`}
                        >
                            <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-400'}`} />
                            <span>{item.label}</span>
                        </button>
                    );
                })}
            </nav>

            <div className="border-t border-slate-800/80 p-3 space-y-2">
                <button
                    type="button"
                    onClick={() => {
                        onNavigate('profile');
                        setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                        activeRoute === 'profile' ? 'bg-slate-900 text-white' : 'hover:bg-slate-900 text-slate-300'
                    }`}
                >
                    <div className="h-7 w-7 rounded-full bg-slate-800 flex items-center justify-center text-slate-300 shrink-0">
                        <UserIcon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="font-medium text-white truncate">{user.name}</p>
                        <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                    </div>
                </button>
                <button
                    type="button"
                    onClick={onLogout}
                    className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:bg-slate-900 hover:text-rose-400 transition-colors cursor-pointer"
                >
                    <LogOut className="h-4 w-4" />
                    <span>Sign Out</span>
                </button>
            </div>
        </div>
    );

    return (
        <div className="min-h-screen flex bg-slate-50">
            <aside className="hidden lg:block shrink-0">{sidebarContent}</aside>

            {mobileOpen && (
                <div className="fixed inset-0 z-50 flex lg:hidden">
                    <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
                    <div className="relative z-10">{sidebarContent}</div>
                </div>
            )}

            <div className="flex-1 flex flex-col min-w-0">
                <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => setMobileOpen(true)}
                            className="lg:hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                            <Menu className="h-5 w-5" />
                        </button>
                        <h1 className="text-base font-semibold text-slate-900">{activeLabel}</h1>
                    </div>

                    <div className="flex items-center gap-2.5">
                        {tenants.length > 0 && (
                            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
                                <Building2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                <select
                                    value={activeTenantId}
                                    onChange={(e) => onTenantChange(Number(e.target.value))}
                                    className="bg-transparent text-xs font-medium text-slate-800 focus:outline-none cursor-pointer max-w-44"
                                    title="Switch active customer workspace"
                                >
                                    {tenants.map((t) => (
                                        <option key={t.id} value={t.id}>
                                            {t.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <button
                            type="button"
                            onClick={() => onNavigate('connection')}
                            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                            <span className="text-xs text-slate-500 hidden sm:inline">WhatsApp:</span>
                            <StatusBadge status={whatsappStatus?.status || 'disconnected'} />
                            {whatsappStatus?.phone_number && whatsappStatus.status === 'connected' && (
                                <span className="text-xs font-mono text-slate-600 hidden md:inline">
                                    +{whatsappStatus.phone_number}
                                </span>
                            )}
                        </button>
                    </div>
                </header>

                <main className="flex-1 p-4 sm:p-6 overflow-y-auto">{children}</main>
            </div>
        </div>
    );
}

import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, getActiveTenantId, setActiveTenantId } from '@/lib/api';
import { AppShell, NavRoute } from '@/components/AppShell';
import { LoadingState, ToastProvider } from '@/components/ui';
import { AiAssistantPage } from '@/pages/AiAssistantPage';
import { AutomationsPage } from '@/pages/AutomationsPage';
import { CampaignsPage } from '@/pages/CampaignsPage';
import { ConnectionPage } from '@/pages/ConnectionPage';
import { ContactsPage } from '@/pages/ContactsPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { InboxPage } from '@/pages/InboxPage';
import { LoginPage } from '@/pages/LoginPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { ReportsPage } from '@/pages/ReportsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { TemplatesPage } from '@/pages/TemplatesPage';
import { TenantsPage } from '@/pages/TenantsPage';
import { WorkflowsPage } from '@/pages/WorkflowsPage';
import { Tenant, User, WhatsAppConnectionStatus } from '@/types';

function App() {
    const [user, setUser] = useState<User | null>(null);
    const [checkingAuth, setCheckingAuth] = useState(true);
    const [route, setRoute] = useState<NavRoute>('dashboard');
    const [inboxConversationId, setInboxConversationId] = useState<number | null>(null);
    const [whatsappStatus, setWhatsappStatus] = useState<WhatsAppConnectionStatus | null>(null);
    const [tenants, setTenants] = useState<Tenant[]>([]);
    const [activeTenantId, setTenantIdState] = useState<number>(getActiveTenantId());

    useEffect(() => {
        api.get('/auth/me')
            .then((res) => setUser(res.data.data.user))
            .catch(() => setUser(null))
            .finally(() => setCheckingAuth(false));
    }, []);

    async function loadTenants() {
        try {
            const res = await api.get('/tenants');
            const list: Tenant[] = res.data.data || [];
            setTenants(list);
            if (list.length > 0 && !list.some((t) => t.id === activeTenantId)) {
                handleSwitchTenant(list[0].id);
            }
        } catch {}
    }

    useEffect(() => {
        if (!user) return;
        loadTenants();
    }, [user]);

    useEffect(() => {
        if (!user) return;
        const fetchWa = () => {
            api.get('/whatsapp/status')
                .then((res) => setWhatsappStatus(res.data.data))
                .catch(() => {});
        };
        fetchWa();
        const timer = setInterval(fetchWa, 10000);
        return () => clearInterval(timer);
    }, [user, activeTenantId]);

    function handleSwitchTenant(nextId: number) {
        setActiveTenantId(nextId);
        setTenantIdState(nextId);
        setInboxConversationId(null);
        setWhatsappStatus(null);
    }

    async function handleLogout() {
        try {
            await api.post('/auth/logout');
        } catch {}
        setUser(null);
        setWhatsappStatus(null);
        setTenants([]);
    }

    if (checkingAuth) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
                <LoadingState label="Starting WhatsApp Automation..." />
            </div>
        );
    }

    if (!user) {
        return <LoginPage onSuccess={(u) => setUser(u)} />;
    }

    return (
        <AppShell
            activeRoute={route}
            onNavigate={(r) => setRoute(r)}
            user={user}
            tenants={tenants}
            activeTenantId={activeTenantId}
            onTenantChange={handleSwitchTenant}
            whatsappStatus={whatsappStatus}
            onLogout={handleLogout}
        >
            <div key={activeTenantId}>
                {route === 'dashboard' && <DashboardPage onNavigate={setRoute} />}
                {route === 'tenants' && (
                    <TenantsPage
                        activeTenantId={activeTenantId}
                        onSwitchTenant={(id) => {
                            handleSwitchTenant(id);
                            setRoute('connection');
                        }}
                        onTenantsChanged={loadTenants}
                    />
                )}
                {route === 'connection' && <ConnectionPage status={whatsappStatus} onStatusChange={setWhatsappStatus} />}
                {route === 'inbox' && <InboxPage initialConversationId={inboxConversationId} />}
                {route === 'contacts' && (
                    <ContactsPage
                        onOpenConversation={(convId) => {
                            setInboxConversationId(convId);
                            setRoute('inbox');
                        }}
                    />
                )}
                {route === 'templates' && <TemplatesPage />}
                {route === 'automations' && <AutomationsPage />}
                {route === 'workflows' && (
                    <WorkflowsPage
                        activeTenant={tenants.find((t) => t.id === activeTenantId)}
                        onTenantUpdated={loadTenants}
                    />
                )}
                {route === 'campaigns' && <CampaignsPage />}
                {route === 'ai' && <AiAssistantPage />}
                {route === 'reports' && <ReportsPage />}
                {route === 'settings' && <SettingsPage />}
                {route === 'profile' && <ProfilePage user={user} onUserUpdated={setUser} />}
            </div>
        </AppShell>
    );
}

const rootEl = document.getElementById('root');
if (rootEl) {
    createRoot(rootEl).render(
        <React.StrictMode>
            <ToastProvider>
                <App />
            </ToastProvider>
        </React.StrictMode>
    );
}

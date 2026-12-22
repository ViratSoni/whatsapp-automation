import React, { useEffect, useState } from 'react';
import { LogOut, Phone, Power, QrCode, RefreshCw, Send, Smartphone, WifiOff } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Button, Card, ConfirmDialog, Input, StatusBadge, Textarea, useToast } from '@/components/ui';
import { WhatsAppConnectionStatus } from '@/types';

export function ConnectionPage({
    status,
    onStatusChange,
}: {
    status: WhatsAppConnectionStatus | null;
    onStatusChange: (next: WhatsAppConnectionStatus) => void;
}) {
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const [confirmLogout, setConfirmLogout] = useState(false);
    const [testPhone, setTestPhone] = useState('');
    const [testMessage, setTestMessage] = useState('');
    const [sendingTest, setSendingTest] = useState(false);

    async function refreshStatus() {
        try {
            const res = await api.get('/whatsapp/status');
            onStatusChange(res.data.data);
        } catch (err) {
            toast.push(getErrorMessage(err, 'Unable to fetch WhatsApp status.'), 'error');
        }
    }

    useEffect(() => {
        refreshStatus();
    }, []);

    // Poll dynamically while waiting for QR, connecting, or reconnecting
    useEffect(() => {
        const currentState = status?.status;
        if (!currentState || !['connecting', 'waiting_for_qr', 'reconnecting'].includes(currentState)) {
            return;
        }
        const timer = setInterval(() => {
            api.get('/whatsapp/status')
                .then((res) => onStatusChange(res.data.data))
                .catch(() => {});
        }, 2500);
        return () => clearInterval(timer);
    }, [status?.status]);

    async function handleConnect() {
        setBusy(true);
        try {
            const res = await api.post('/whatsapp/connect');
            onStatusChange(res.data.data);
            toast.push('WhatsApp connection initiated.', 'info');
        } catch (err) {
            toast.push(getErrorMessage(err, 'Connection failed.'), 'error');
        } finally {
            setBusy(false);
        }
    }

    async function handleDisconnect(logout = false) {
        setBusy(true);
        try {
            const res = await api.post('/whatsapp/disconnect', { logout });
            onStatusChange(res.data.data);
            setConfirmLogout(false);
            toast.push(logout ? 'WhatsApp session logged out and cleared.' : 'WhatsApp disconnected.', 'success');
        } catch (err) {
            toast.push(getErrorMessage(err, 'Disconnect failed.'), 'error');
        } finally {
            setBusy(false);
        }
    }

    async function handleSendTest(e: React.FormEvent) {
        e.preventDefault();
        setSendingTest(true);
        try {
            const res = await api.post('/messages/send', {
                phone_number: testPhone,
                content: testMessage,
            });
            if (res.data.success) {
                toast.push('Message sent to WhatsApp!', 'success');
                setTestMessage('');
            } else {
                toast.push(res.data.message || 'Failed to send.', 'error');
            }
        } catch (err) {
            toast.push(getErrorMessage(err, 'Failed to send test message.'), 'error');
        } finally {
            setSendingTest(false);
        }
    }

    const currentStatus = status?.status || 'disconnected';

    return (
        <div className="space-y-6 max-w-5xl">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card
                    title="WhatsApp Account Connection"
                    subtitle="Manage your Node.js Baileys connection and QR authentication"
                    actions={
                        <Button size="sm" variant="secondary" onClick={refreshStatus}>
                            <RefreshCw className="h-3.5 w-3.5" />
                            Refresh
                        </Button>
                    }
                >
                    <div className="space-y-5">
                        <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 p-4">
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-emerald-600">
                                    <Smartphone className="h-5 w-5" />
                                </div>
                                <div>
                                    <p className="text-xs text-slate-500">Current State</p>
                                    <div className="mt-0.5">
                                        <StatusBadge status={currentStatus} />
                                    </div>
                                </div>
                            </div>
                            {status?.phone_number && (
                                <div className="text-right">
                                    <p className="text-xs text-slate-500">Connected Number</p>
                                    <p className="text-sm font-semibold font-mono text-slate-900 flex items-center justify-end gap-1 mt-0.5">
                                        <Phone className="h-3.5 w-3.5 text-emerald-600" />+{status.phone_number}
                                    </p>
                                    {status.display_name && <p className="text-xs text-slate-500">{status.display_name}</p>}
                                </div>
                            )}
                        </div>

                        {status?.last_error && (
                            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                                {status.last_error}
                            </div>
                        )}

                        <div className="flex flex-wrap gap-2.5">
                            {currentStatus !== 'connected' && (
                                <Button onClick={handleConnect} loading={busy}>
                                    <Power className="h-4 w-4" />
                                    {currentStatus === 'disconnected' || currentStatus === 'logged_out'
                                        ? 'Connect WhatsApp'
                                        : 'Reconnect'}
                                </Button>
                            )}

                            {currentStatus === 'connected' && (
                                <Button variant="secondary" onClick={() => handleDisconnect(false)} loading={busy}>
                                    <WifiOff className="h-4 w-4" />
                                    Disconnect
                                </Button>
                            )}

                            {(currentStatus === 'connected' || currentStatus === 'disconnected' || currentStatus === 'reconnecting') && (
                                <Button variant="danger" onClick={() => setConfirmLogout(true)} disabled={busy}>
                                    <LogOut className="h-4 w-4" />
                                    Logout Session
                                </Button>
                            )}
                        </div>

                        <div className="border-t border-slate-100 pt-4 text-xs text-slate-500 space-y-1">
                            <p>Session persistence: Authentication keys are stored locally in the Node.js Baileys service and restored automatically on restart.</p>
                            <p>Last connected: {status?.last_connected_at ? new Date(status.last_connected_at).toLocaleString() : 'Never'}</p>
                        </div>
                    </div>
                </Card>

                <Card title="QR Code Pairing" subtitle="Scan with WhatsApp on your phone → Linked Devices → Link a Device">
                    {currentStatus === 'connected' ? (
                        <div className="flex flex-col items-center justify-center py-8 text-center">
                            <div className="h-14 w-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
                                <Smartphone className="h-7 w-7" />
                            </div>
                            <p className="text-sm font-semibold text-slate-900">WhatsApp is Connected</p>
                            <p className="text-xs text-slate-500 mt-1">
                                Active session for +{status?.phone_number}. Messages are syncing in real time.
                            </p>
                        </div>
                    ) : status?.qr_code ? (
                        <div className="flex flex-col items-center justify-center py-2">
                            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                                <img src={status.qr_code} alt="WhatsApp QR Code" className="h-64 w-64" />
                            </div>
                            <p className="mt-3 text-xs text-slate-500">
                                QR refreshes automatically when Baileys issues a new code.
                            </p>
                        </div>
                    ) : (
                        <div className="flex flex-col items-center justify-center py-10 text-center">
                            <div className="h-12 w-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                                <QrCode className="h-6 w-6" />
                            </div>
                            <p className="text-sm font-medium text-slate-700">
                                {currentStatus === 'connecting' || currentStatus === 'reconnecting'
                                    ? 'Waiting for QR code from Baileys...'
                                    : 'Click "Connect WhatsApp" to generate a QR code'}
                            </p>
                            <p className="text-xs text-slate-400 mt-1">
                                Ensure the local Node.js WhatsApp service is running on port 3001.
                            </p>
                        </div>
                    )}
                </Card>
            </div>

            <Card title="Quick Test Message" subtitle="Include full country code without '+' (e.g. 919033802545 for India, 14155550123 for US)">
                <form onSubmit={handleSendTest} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                    <Input
                        label="Recipient WhatsApp Number (with country code)"
                        placeholder="919033802545"
                        value={testPhone}
                        onChange={(e) => setTestPhone(e.target.value)}
                        required
                    />
                    <div className="md:col-span-2 flex gap-3 items-end">
                        <div className="flex-1">
                            <Textarea
                                label="Message Text"
                                rows={1}
                                placeholder="Hello from WhatsApp Automation!"
                                value={testMessage}
                                onChange={(e) => setTestMessage(e.target.value)}
                                required
                            />
                        </div>
                        <Button type="submit" loading={sendingTest} disabled={currentStatus !== 'connected'}>
                            <Send className="h-4 w-4" />
                            Send
                        </Button>
                    </div>
                </form>
            </Card>

            <ConfirmDialog
                open={confirmLogout}
                onClose={() => setConfirmLogout(false)}
                onConfirm={() => handleDisconnect(true)}
                title="Logout WhatsApp Session?"
                message="This will unlink the device from WhatsApp and clear the saved Baileys authentication credentials. You will need to scan a new QR code to reconnect."
                confirmText="Logout & Clear Session"
                loading={busy}
            />
        </div>
    );
}

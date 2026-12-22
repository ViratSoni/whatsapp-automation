import React, { useState } from 'react';
import { MessageSquare, ShieldCheck } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Button, Input, useToast } from '@/components/ui';
import { User } from '@/types';

export function LoginPage({ onSuccess }: { onSuccess: (user: User) => void }) {
    const toast = useToast();
    const [mode, setMode] = useState<'login' | 'forgot' | 'confirm'>('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [remember, setRemember] = useState(true);
    const [resetToken, setResetToken] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [localDebugToken, setLocalDebugToken] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    async function handleLogin(e: React.FormEvent) {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const res = await api.post('/auth/login', { email, password, remember });
            toast.push('Signed in successfully.', 'success');
            onSuccess(res.data.data.user);
        } catch (err) {
            setError(getErrorMessage(err, 'Invalid credentials.'));
        } finally {
            setLoading(false);
        }
    }

    async function handleRequestReset(e: React.FormEvent) {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const res = await api.post('/auth/password-reset/request', { email });
            const token = res.data?.data?.local_reset_token || null;
            setLocalDebugToken(token);
            if (token) setResetToken(token);
            toast.push(res.data.message || 'Reset token generated.', 'info');
            setMode('confirm');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }

    async function handleConfirmReset(e: React.FormEvent) {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            await api.post('/auth/password-reset/confirm', {
                email,
                token: resetToken,
                password: newPassword,
                password_confirmation: confirmPassword,
            });
            toast.push('Password reset complete. Sign in with your new password.', 'success');
            setMode('login');
            setPassword('');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
            <div className="mx-auto w-full max-w-md">
                <div className="flex items-center justify-center gap-3 mb-6">
                    <div className="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                        <MessageSquare className="h-5 w-5" />
                    </div>
                    <div>
                        <h1 className="text-lg font-semibold text-slate-900">WhatsApp Automation</h1>
                        <p className="text-xs text-slate-500">Business Operations Console</p>
                    </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                    <div className="mb-5">
                        <h2 className="text-base font-semibold text-slate-900">
                            {mode === 'login' && 'Sign in to your account'}
                            {mode === 'forgot' && 'Reset your password'}
                            {mode === 'confirm' && 'Enter reset token'}
                        </h2>
                        <p className="text-xs text-slate-500 mt-1">
                            {mode === 'login' && 'Enter your administrator credentials to access the dashboard.'}
                            {mode === 'forgot' && 'Generate a password reset token for your administrator email.'}
                            {mode === 'confirm' && 'Provide the reset token and choose a new password.'}
                        </p>
                    </div>

                    {error && (
                        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                            {error}
                        </div>
                    )}

                    {mode === 'login' && (
                        <form onSubmit={handleLogin} className="space-y-4">
                            <Input
                                label="Email Address"
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="admin@whatsapp.local"
                            />
                            <Input
                                label="Password"
                                type="password"
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="••••••••"
                            />
                            <div className="flex items-center justify-between text-xs">
                                <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={remember}
                                        onChange={(e) => setRemember(e.target.checked)}
                                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                    />
                                    Keep me signed in
                                </label>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setError('');
                                        setMode('forgot');
                                    }}
                                    className="font-medium text-emerald-600 hover:text-emerald-700"
                                >
                                    Forgot password?
                                </button>
                            </div>
                            <Button type="submit" loading={loading} className="w-full">
                                Sign In
                            </Button>
                        </form>
                    )}

                    {mode === 'forgot' && (
                        <form onSubmit={handleRequestReset} className="space-y-4">
                            <Input
                                label="Administrator Email"
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="admin@whatsapp.local"
                            />
                            <div className="flex gap-2">
                                <Button type="button" variant="secondary" className="w-full" onClick={() => setMode('login')}>
                                    Back
                                </Button>
                                <Button type="submit" loading={loading} className="w-full">
                                    Generate Token
                                </Button>
                            </div>
                        </form>
                    )}

                    {mode === 'confirm' && (
                        <form onSubmit={handleConfirmReset} className="space-y-4">
                            {localDebugToken && (
                                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                                    Local reset token generated: <code className="font-mono font-semibold">{localDebugToken}</code>
                                </div>
                            )}
                            <Input label="Reset Token" required value={resetToken} onChange={(e) => setResetToken(e.target.value)} />
                            <Input
                                label="New Password"
                                type="password"
                                required
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                            />
                            <Input
                                label="Confirm Password"
                                type="password"
                                required
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                            />
                            <div className="flex gap-2">
                                <Button type="button" variant="secondary" className="w-full" onClick={() => setMode('login')}>
                                    Cancel
                                </Button>
                                <Button type="submit" loading={loading} className="w-full">
                                    Reset Password
                                </Button>
                            </div>
                        </form>
                    )}
                </div>

                <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Protected session authentication · Local Baileys Gateway</span>
                </div>
            </div>
        </div>
    );
}

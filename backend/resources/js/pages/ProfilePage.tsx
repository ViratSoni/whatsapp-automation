import React, { useState } from 'react';
import { api, getErrorMessage } from '@/lib/api';
import { Button, Card, Input, useToast } from '@/components/ui';
import { User } from '@/types';

export function ProfilePage({ user, onUserUpdated }: { user: User; onUserUpdated: (u: User) => void }) {
    const toast = useToast();
    const [name, setName] = useState(user.name);
    const [email, setEmail] = useState(user.email);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [saving, setSaving] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await api.put('/auth/profile', {
                name,
                email,
                current_password: currentPassword || undefined,
                new_password: newPassword || undefined,
                new_password_confirmation: confirmPassword || undefined,
            });
            onUserUpdated(res.data.data.user);
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            toast.push('Administrator profile updated.', 'success');
        } catch (err) {
            toast.push(getErrorMessage(err), 'error');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="max-w-xl">
            <Card title="Administrator Profile" subtitle="Update your account details or change your password">
                <form onSubmit={handleSubmit} className="space-y-4">
                    <Input label="Name" required value={name} onChange={(e) => setName(e.target.value)} />
                    <Input label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                    <div className="border-t border-slate-100 pt-4 space-y-3">
                        <p className="text-xs font-medium text-slate-600">Change Password (optional)</p>
                        <Input
                            label="Current Password"
                            type="password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                        />
                        <Input
                            label="New Password"
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                        />
                        <Input
                            label="Confirm New Password"
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                        />
                    </div>
                    <Button type="submit" loading={saving}>
                        Save Changes
                    </Button>
                </form>
            </Card>
        </div>
    );
}

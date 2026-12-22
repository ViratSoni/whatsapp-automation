import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, Search, X } from 'lucide-react';

/* ---------- Toast System ---------- */
type ToastType = 'success' | 'error' | 'info';
interface ToastItem {
    id: number;
    type: ToastType;
    message: string;
}

const ToastContext = createContext<{ push: (message: string, type?: ToastType) => void }>({
    push: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
    const [toasts, setToasts] = useState<ToastItem[]>([]);

    const push = useCallback((message: string, type: ToastType = 'info') => {
        const id = Date.now() + Math.floor(Math.random() * 1000);
        setToasts((prev) => [...prev, { id, type, message }]);
        setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== id));
        }, 4200);
    }, []);

    return (
        <ToastContext.Provider value={{ push }}>
            {children}
            <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
                {toasts.map((t) => (
                    <div
                        key={t.id}
                        className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lg bg-white ${
                            t.type === 'success'
                                ? 'border-emerald-200 text-emerald-900'
                                : t.type === 'error'
                                ? 'border-rose-200 text-rose-900'
                                : 'border-slate-200 text-slate-800'
                        }`}
                    >
                        {t.type === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />}
                        {t.type === 'error' && <AlertCircle className="h-4 w-4 text-rose-600 mt-0.5 shrink-0" />}
                        {t.type === 'info' && <Info className="h-4 w-4 text-slate-500 mt-0.5 shrink-0" />}
                        <span className="flex-1">{t.message}</span>
                        <button
                            type="button"
                            onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                            className="text-slate-400 hover:text-slate-600"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}

export function useToast() {
    return useContext(ToastContext);
}

/* ---------- Buttons ---------- */
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
    size?: 'sm' | 'md';
    loading?: boolean;
}

export function Button({
    variant = 'primary',
    size = 'md',
    loading = false,
    className = '',
    children,
    disabled,
    ...rest
}: ButtonProps) {
    const base =
        'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
    const sizes = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm';
    const variants: Record<string, string> = {
        primary: 'bg-emerald-600 text-white hover:bg-emerald-700 focus:ring-emerald-500',
        secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 focus:ring-slate-400',
        danger: 'bg-rose-600 text-white hover:bg-rose-700 focus:ring-rose-500',
        ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus:ring-slate-400',
    };

    return (
        <button className={`${base} ${sizes} ${variants[variant]} ${className}`} disabled={disabled || loading} {...rest}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {children}
        </button>
    );
}

/* ---------- Inputs ---------- */
export function Input({
    label,
    error,
    className = '',
    ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }) {
    return (
        <div className="space-y-1">
            {label && <label className="block text-xs font-medium text-slate-700">{label}</label>}
            <input
                className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 ${className}`}
                {...rest}
            />
            {error && <p className="text-xs text-rose-600">{error}</p>}
        </div>
    );
}

export function Textarea({
    label,
    error,
    className = '',
    ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string }) {
    return (
        <div className="space-y-1">
            {label && <label className="block text-xs font-medium text-slate-700">{label}</label>}
            <textarea
                className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 ${className}`}
                {...rest}
            />
            {error && <p className="text-xs text-rose-600">{error}</p>}
        </div>
    );
}

export function Select({
    label,
    className = '',
    children,
    ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
    return (
        <div className="space-y-1">
            {label && <label className="block text-xs font-medium text-slate-700">{label}</label>}
            <select
                className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 ${className}`}
                {...rest}
            >
                {children}
            </select>
        </div>
    );
}

export function SearchInput({
    value,
    onChange,
    placeholder = 'Search...',
}: {
    value: string;
    onChange: (val: string) => void;
    placeholder?: string;
}) {
    return (
        <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
                type="text"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
        </div>
    );
}

/* ---------- Card & Badge ---------- */
export function Card({
    title,
    subtitle,
    actions,
    children,
    className = '',
}: {
    title?: string;
    subtitle?: string;
    actions?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={`bg-white rounded-xl border border-slate-200 shadow-xs ${className}`}>
            {(title || actions) && (
                <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4">
                    <div>
                        {title && <h3 className="text-sm font-semibold text-slate-900">{title}</h3>}
                        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
                    </div>
                    {actions && <div className="flex items-center gap-2">{actions}</div>}
                </div>
            )}
            <div className="p-5">{children}</div>
        </div>
    );
}

const BADGE_STYLES: Record<string, string> = {
    connected: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    opted_in: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    read: 'bg-sky-50 text-sky-700 border-sky-200',
    sent: 'bg-slate-100 text-slate-700 border-slate-200',
    open: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    running: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    connecting: 'bg-amber-50 text-amber-700 border-amber-200',
    waiting_for_qr: 'bg-amber-50 text-amber-700 border-amber-200',
    reconnecting: 'bg-amber-50 text-amber-700 border-amber-200',
    scheduled: 'bg-amber-50 text-amber-700 border-amber-200',
    pending: 'bg-amber-50 text-amber-700 border-amber-200',
    queued: 'bg-slate-100 text-slate-700 border-slate-200',
    paused: 'bg-amber-50 text-amber-700 border-amber-200',
    resolved: 'bg-slate-100 text-slate-600 border-slate-200',
    archived: 'bg-slate-100 text-slate-500 border-slate-200',
    disconnected: 'bg-slate-100 text-slate-600 border-slate-200',
    draft: 'bg-slate-100 text-slate-600 border-slate-200',
    logged_out: 'bg-rose-50 text-rose-700 border-rose-200',
    connection_error: 'bg-rose-50 text-rose-700 border-rose-200',
    failed: 'bg-rose-50 text-rose-700 border-rose-200',
    opted_out: 'bg-rose-50 text-rose-700 border-rose-200',
    cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
    skipped_opt_out: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
    const style = BADGE_STYLES[status] ?? 'bg-slate-100 text-slate-700 border-slate-200';
    const text = label ?? status.replace(/_/g, ' ');
    return (
        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${style}`}>
            {text}
        </span>
    );
}

/* ---------- Modal & Confirmation ---------- */
export function Modal({
    open,
    onClose,
    title,
    children,
    maxWidth = 'max-w-lg',
}: {
    open: boolean;
    onClose: () => void;
    title: string;
    children: React.ReactNode;
    maxWidth?: string;
}) {
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
            <div className={`w-full ${maxWidth} rounded-xl bg-white border border-slate-200 shadow-xl my-8`}>
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                    <h3 className="text-base font-semibold text-slate-900">{title}</h3>
                    <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <div className="p-5 max-h-[80vh] overflow-y-auto">{children}</div>
            </div>
        </div>
    );
}

export function ConfirmDialog({
    open,
    onClose,
    onConfirm,
    title,
    message,
    confirmText = 'Confirm',
    danger = true,
    loading = false,
}: {
    open: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    message: string;
    confirmText?: string;
    danger?: boolean;
    loading?: boolean;
}) {
    return (
        <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
            <p className="text-sm text-slate-600 mb-5">{message}</p>
            <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={onClose} disabled={loading}>
                    Cancel
                </Button>
                <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
                    {confirmText}
                </Button>
            </div>
        </Modal>
    );
}

/* ---------- States & Pagination ---------- */
export function LoadingState({ label = 'Loading...' }: { label?: string }) {
    return (
        <div className="flex items-center justify-center py-12 text-sm text-slate-500 gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
            <span>{label}</span>
        </div>
    );
}

export function EmptyState({
    icon,
    title,
    description,
    action,
}: {
    icon?: React.ReactNode;
    title: string;
    description: string;
    action?: React.ReactNode;
}) {
    return (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
            {icon && <div className="mb-3 rounded-full bg-slate-100 p-3 text-slate-500">{icon}</div>}
            <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
            <p className="mt-1 max-w-sm text-xs text-slate-500">{description}</p>
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}

export function Pagination({
    currentPage,
    lastPage,
    onPageChange,
}: {
    currentPage: number;
    lastPage: number;
    onPageChange: (page: number) => void;
}) {
    if (lastPage <= 1) return null;
    return (
        <div className="flex items-center justify-between border-t border-slate-100 pt-4 mt-4 text-xs text-slate-600">
            <span>
                Page {currentPage} of {lastPage}
            </span>
            <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)}>
                    Previous
                </Button>
                <Button size="sm" variant="secondary" disabled={currentPage >= lastPage} onClick={() => onPageChange(currentPage + 1)}>
                    Next
                </Button>
            </div>
        </div>
    );
}

import axios, { InternalAxiosRequestConfig } from 'axios';

export const api = axios.create({
    baseURL: '/api',
    withCredentials: true,
    xsrfCookieName: 'XSRF-TOKEN',
    xsrfHeaderName: 'X-XSRF-TOKEN',
    headers: {
        'Accept': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
    },
});

const TENANT_STORAGE_KEY = 'wa_active_tenant_id';

export function getActiveTenantId(): number {
    const raw = localStorage.getItem(TENANT_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 1;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function setActiveTenantId(id: number): void {
    localStorage.setItem(TENANT_STORAGE_KEY, String(id));
}

function getMetaCsrfToken(): string | null {
    return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || null;
}

export function syncCsrfToken(token?: string | null): void {
    if (!token) return;
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta) {
        meta.setAttribute('content', token);
    }
}

function hasXsrfCookie(): boolean {
    return document.cookie.split(';').some((c) => c.trim().startsWith('XSRF-TOKEN='));
}

api.interceptors.request.use((config) => {
    config.headers['X-Tenant-Id'] = String(getActiveTenantId());
    // Prefer Laravel's live XSRF-TOKEN cookie (handled automatically by Axios via X-XSRF-TOKEN).
    // Only fall back to the DOM meta tag when the cookie is not present.
    if (!hasXsrfCookie()) {
        const metaToken = getMetaCsrfToken();
        if (metaToken) {
            config.headers['X-CSRF-TOKEN'] = metaToken;
        }
    } else if (config.headers['X-CSRF-TOKEN']) {
        delete config.headers['X-CSRF-TOKEN'];
    }
    return config;
});

api.interceptors.response.use(
    (response) => {
        const newToken = (response.data as { data?: { csrf_token?: string } })?.data?.csrf_token;
        if (newToken) {
            syncCsrfToken(newToken);
        }
        return response;
    },
    async (error) => {
        const originalConfig = error?.config as (InternalAxiosRequestConfig & { _csrfRetried?: boolean }) | undefined;
        if (axios.isAxiosError(error) && error.response?.status === 419 && originalConfig && !originalConfig._csrfRetried) {
            originalConfig._csrfRetried = true;
            try {
                const csrfRes = await axios.get('/api/auth/csrf', { withCredentials: true });
                const freshToken = csrfRes.data?.data?.csrf_token;
                syncCsrfToken(freshToken);
                if (originalConfig.headers) {
                    delete originalConfig.headers['X-CSRF-TOKEN'];
                    if (freshToken && !hasXsrfCookie()) {
                        originalConfig.headers['X-CSRF-TOKEN'] = freshToken;
                    }
                }
                return api.request(originalConfig);
            } catch {
                // fall through to original error
            }
        }
        return Promise.reject(error);
    }
);

export function getErrorMessage(error: unknown, fallback = 'Something went wrong.'): string {
    if (axios.isAxiosError(error)) {
        const data = error.response?.data as { message?: string; errors?: Record<string, string[]> } | undefined;
        if (data?.errors) {
            const first = Object.values(data.errors).flat()[0];
            if (first) return first;
        }
        if (data?.message) return data.message;
        return error.message || fallback;
    }
    if (error instanceof Error) return error.message;
    return fallback;
}

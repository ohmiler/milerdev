'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createAuthClient } from 'better-auth/react';
import type { AppSession } from '@/lib/auth/types';
import { deadlineSignal } from '@/lib/deadline-signal';

/** 'error' means the server did not say who this is. It is not a guest: a learner may be behind it. */
export type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

// The session answer is small; past this the screen says so instead of waiting on.
export const SESSION_REQUEST_TIMEOUT_MS = 10_000;
// When nothing is known yet, a failed request is repeated after each of these waits.
const SESSION_RETRY_DELAYS_MS = [500, 1_500];

export interface ClientSessionContextValue {
    data: AppSession | null;
    status: SessionStatus;
    update: () => Promise<AppSession | null>;
}

const authClient = createAuthClient({
    basePath: '/api/auth',
});

const SessionContext = createContext<ClientSessionContextValue | null>(null);
const sessionListeners = new Set<() => void>();

function notifySessionListeners() {
    for (const listener of sessionListeners) {
        listener();
    }
}

type SessionFetchResult =
    | { ok: true; session: AppSession | null }
    | { ok: false; timedOut?: boolean };

async function fetchCurrentSessionResult(): Promise<SessionFetchResult> {
    try {
        const response = await fetch('/api/auth/session', {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            signal: deadlineSignal(SESSION_REQUEST_TIMEOUT_MS),
        });
        if (response.status === 401) return { ok: true, session: null };
        if (!response.ok) return { ok: false };
        const data = (await response.json()) as AppSession | null;
        return { ok: true, session: data?.user?.id ? data : null };
    } catch (error) {
        return { ok: false, timedOut: error instanceof DOMException && error.name === 'TimeoutError' };
    }
}

/** A request that ran out of time is not repeated: the visitor has already waited for it. */
async function fetchSessionWithRetries(isActive: () => boolean): Promise<SessionFetchResult> {
    let result = await fetchCurrentSessionResult();
    for (const delay of SESSION_RETRY_DELAYS_MS) {
        if (result.ok || result.timedOut || !isActive()) break;
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (!isActive()) break;
        result = await fetchCurrentSessionResult();
    }
    return result;
}

async function fetchCurrentSession(): Promise<AppSession | null> {
    const result = await fetchCurrentSessionResult();
    return result.ok ? result.session : null;
}

export function SessionProvider({
    children,
    session: initialSession,
}: {
    children: ReactNode;
    session?: AppSession | null;
}) {
    const [data, setData] = useState<AppSession | null>(initialSession ?? null);
    const [status, setStatus] = useState<SessionStatus>(
        initialSession === undefined
            ? 'loading'
            : initialSession?.user?.id
                ? 'authenticated'
                : 'unauthenticated'
    );
    const dataRef = useRef<AppSession | null>(data);
    useEffect(() => {
        dataRef.current = data;
    }, [data]);

    const applySessionResult = useCallback((result: SessionFetchResult): AppSession | null => {
        if (!result.ok) {
            // Preserve the last confirmed session across transient 5xx/offline blips
            // (for example, returning from a mobile banking app on window.focus).
            setStatus((current) => (current === 'loading' ? 'error' : current));
            return dataRef.current;
        }
        dataRef.current = result.session;
        setData(result.session);
        setStatus(result.session?.user?.id ? 'authenticated' : 'unauthenticated');
        return result.session;
    }, []);

    const refresh = useCallback(async () => {
        setStatus((current) => (current === 'error' ? 'loading' : current));
        const result = await fetchCurrentSessionResult();
        return applySessionResult(result);
    }, [applySessionResult]);

    useEffect(() => {
        let active = true;
        const sync = () => {
            void fetchCurrentSessionResult().then((result) => {
                if (!active) return;
                applySessionResult(result);
            });
        };

        // Signing in or out makes the last answer wrong, so a failure here leaves the session unknown.
        const syncAfterChange = () => {
            void fetchSessionWithRetries(() => active).then((result) => {
                if (!active) return;
                if (!result.ok) {
                    dataRef.current = null;
                    setData(null);
                    setStatus('error');
                    return;
                }
                applySessionResult(result);
            });
        };

        if (initialSession === undefined) {
            void fetchSessionWithRetries(() => active).then((result) => {
                if (active) applySessionResult(result);
            });
        }
        sessionListeners.add(syncAfterChange);
        window.addEventListener('focus', sync);
        return () => {
            active = false;
            sessionListeners.delete(syncAfterChange);
            window.removeEventListener('focus', sync);
        };
    }, [initialSession, applySessionResult]);

    return (
        <SessionContext.Provider value={{ data, status, update: refresh }}>
            {children}
        </SessionContext.Provider>
    );
}

export function useSession(): ClientSessionContextValue {
    const context = useContext(SessionContext);
    if (context) return context;
    return {
        data: null,
        status: 'unauthenticated',
        update: fetchCurrentSession,
    };
}

export interface SignInResult {
    ok: boolean;
    error?: string | null;
    /** HTTP status of a failed credentials sign-in, so a wrong password (401) reads apart from an outage. */
    status?: number;
    url?: string | null;
}

export async function signIn(
    provider: 'credentials' | 'google',
    options?: {
        email?: string;
        password?: string;
        redirect?: boolean;
        callbackUrl?: string;
    },
): Promise<SignInResult | undefined> {
    if (provider === 'google') {
        const callbackURL = options?.callbackUrl || '/dashboard';
        const errorCallbackURL =
            callbackURL && callbackURL !== '/dashboard' && callbackURL.startsWith('/') && !callbackURL.startsWith('//')
                ? `/login?callbackUrl=${encodeURIComponent(callbackURL)}`
                : '/login';
        const result = await authClient.signIn.social({
            provider: 'google',
            callbackURL,
            errorCallbackURL,
        });
        if (result?.error) {
            return {
                ok: false,
                error: result.error.code || result.error.message || 'OAuthSignin',
            };
        }
        return { ok: true, error: null };
    }

    const response = await fetch('/api/auth/credentials/signin', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            email: options?.email ?? '',
            password: options?.password ?? '',
        }),
    });

    const body = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
    if (!response.ok || body?.error) {
        return {
            ok: false,
            error: body?.error || body?.message || 'CredentialsSignin',
            status: response.status,
        };
    }

    notifySessionListeners();
    if (options?.redirect !== false && options?.callbackUrl && typeof window !== 'undefined') {
        window.location.assign(options.callbackUrl);
    }
    return { ok: true, error: null, url: options?.callbackUrl ?? null };
}

export async function signOut(options?: {
    callbackUrl?: string;
    redirect?: boolean;
}): Promise<void> {
    try {
        await authClient.signOut();
    } finally {
        notifySessionListeners();
        if (options?.redirect !== false && typeof window !== 'undefined') {
            window.location.assign(options?.callbackUrl || '/');
        }
    }
}

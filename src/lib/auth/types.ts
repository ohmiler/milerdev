export interface AppSessionUser {
    id: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
    role: string;
    sessionVersion?: number;
}

export interface AppSession {
    user: AppSessionUser;
    expires: string;
}

export interface AppAuthUser {
    id?: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
    role?: string;
    sessionVersion?: number;
}

export interface AppAuthToken {
    id?: string;
    role?: string;
    sid?: string;
    sessionVersion?: number;
    sessionIssuedAt?: number;
    iat?: number;
    exp?: number;
    [key: string]: unknown;
}

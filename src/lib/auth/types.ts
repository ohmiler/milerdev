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

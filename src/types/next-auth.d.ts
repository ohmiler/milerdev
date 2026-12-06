import { DefaultSession } from "next-auth";

declare module "next-auth" {
    interface User {
        sessionVersion?: number;
    }

    interface Session {
        user: {
            id: string;
            role: string;
        } & DefaultSession["user"];
    }
}

declare module "next-auth/jwt" {
    interface JWT {
        id: string;
        role: string;
        sessionVersion: number;
        sid?: string;
        sessionIssuedAt?: number;
    }
}

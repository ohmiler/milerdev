export class OAuthAccountNotLinkedError extends Error {
    readonly code = 'OAuthAccountNotLinked';
    constructor(message = 'Account linking requires account recovery') {
        super(message);
        this.name = 'OAuthAccountNotLinked';
    }
}

export interface AccountLinkingAdapter {
    createUser?: (user: { id?: string; [key: string]: unknown }) => Promise<{ id: string; [key: string]: unknown }>;
    linkAccount?: (account: { userId: string; [key: string]: unknown }) => Promise<unknown>;
    [key: string]: unknown;
}

/**
 * Only a user created by this request may receive an initial OAuth link.
 * Existing linked identities sign in through provider lookup, not account linking.
 */
export function restrictAccountLinking<T extends AccountLinkingAdapter>(adapter: T): T {
    const { createUser, linkAccount } = adapter;
    if (!createUser || !linkAccount) {
        throw new Error('Account linking requires a user and account adapter');
    }

    const newUserIds = new Set<string>();

    return {
        ...adapter,
        async createUser(user: { id?: string; [key: string]: unknown }) {
            const created = await createUser(user);
            newUserIds.add(created.id);
            return created;
        },
        async linkAccount(account: { userId: string; [key: string]: unknown }) {
            if (!newUserIds.delete(account.userId)) {
                throw new OAuthAccountNotLinkedError('Account linking requires account recovery');
            }
            // Never persist unused OAuth bearer/identity tokens at rest in MySQL.
            const sanitizedAccount = { ...account };
            delete sanitizedAccount.access_token;
            delete sanitizedAccount.refresh_token;
            delete sanitizedAccount.id_token;
            delete sanitizedAccount.session_state;
            await linkAccount(sanitizedAccount);
        },
    };
}

import { describe, expect, it, vi } from 'vitest';
import { OAuthAccountNotLinkedError, restrictAccountLinking } from '@/lib/auth/account-linking';
import { createGoogleProvider } from '@/lib/auth/google';

describe('Google account linking guard', () => {
    it('configures Google provider with implicit email account linking disabled', () => {
        const provider = createGoogleProvider({
            clientId: 'test-client',
            clientSecret: 'test-placeholder',
        });
        expect(provider.id).toBe('google');
        expect(provider.allowDangerousEmailAccountLinking).toBe(false);
    });

    it('allows initial link only for a user created in the same request and blocks replays', async () => {
        const linkedAccounts: Array<{ userId: string }> = [];
        const adapter = restrictAccountLinking({
            createUser: vi.fn(async (data) => ({ ...data, id: 'new-user-1' })),
            linkAccount: vi.fn(async (account) => {
                linkedAccounts.push(account);
            }),
        });

        await expect(adapter.linkAccount!({ userId: 'pre-existing-user' }))
            .rejects.toBeInstanceOf(OAuthAccountNotLinkedError);
        expect(linkedAccounts).toEqual([]);

        const created = await adapter.createUser!({ email: 'new@example.test' });
        await adapter.linkAccount!({ userId: created.id });
        expect(linkedAccounts).toEqual([{ userId: 'new-user-1' }]);

        // A retry or second link attempt for the same user must fail closed.
        await expect(adapter.linkAccount!({ userId: created.id }))
            .rejects.toBeInstanceOf(OAuthAccountNotLinkedError);
    });

    it('does not grant a link when user creation fails', async () => {
        const adapter = restrictAccountLinking({
            createUser: vi.fn(async (_data: { id?: string; [key: string]: unknown }) => {
                void _data;
                throw new Error('duplicate email');
            }),
            linkAccount: vi.fn(),
        });

        await expect(adapter.createUser!({ email: 'dup@example.test' })).rejects.toThrow('duplicate email');
        await expect(adapter.linkAccount!({ userId: 'existing-id' }))
            .rejects.toBeInstanceOf(OAuthAccountNotLinkedError);
    });
});

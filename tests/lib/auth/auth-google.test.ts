import { describe, expect, it } from 'vitest';

import { normalizeGoogleCallbackIssuer } from '@/lib/auth/google';

describe('Google auth policy', () => {
    it('normalizes missing or bare Google callback issuers', () => {
        const missingIssuerUrl = new URL('https://milerdev.com/api/auth/callback/google?code=abc&state=xyz');
        const bareIssuerUrl = new URL('https://milerdev.com/api/auth/callback/google?code=abc&state=xyz&iss=accounts.google.com');
        const unrelatedUrl = new URL('https://milerdev.com/login?iss=accounts.google.com');

        expect(normalizeGoogleCallbackIssuer(missingIssuerUrl)).toBe(true);
        expect(missingIssuerUrl.searchParams.get('iss')).toBe('https://accounts.google.com');

        expect(normalizeGoogleCallbackIssuer(bareIssuerUrl)).toBe(true);
        expect(bareIssuerUrl.searchParams.get('iss')).toBe('https://accounts.google.com');

        expect(normalizeGoogleCallbackIssuer(unrelatedUrl)).toBe(false);
        expect(unrelatedUrl.searchParams.get('iss')).toBe('accounts.google.com');
    });
});

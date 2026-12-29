import { describe, expect, it } from 'vitest';

import {
    ADMIN_MAX_SESSION_AGE_SECONDS,
    MEMBER_MAX_SESSION_AGE_SECONDS,
} from '@/lib/auth/session';

describe('JWT session policy', () => {
    it('exports 24h admin and 30d member absolute session ceilings', () => {
        expect(ADMIN_MAX_SESSION_AGE_SECONDS).toBe(24 * 60 * 60);
        expect(MEMBER_MAX_SESSION_AGE_SECONDS).toBe(30 * 24 * 60 * 60);
    });
});

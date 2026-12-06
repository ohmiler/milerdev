import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    checkRateLimit,
    InMemoryRateLimitStore,
    rateLimitResponse,
    rateLimits,
    getClientIP,
    getClientThrottleKey,
} from '@/lib/security/rate-limit';
import { throttleKeyForIP } from '@/lib/security/client-ip';

describe('Rate Limiter', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('checkRateLimit', () => {
        it('should allow requests within limit', () => {
            const key = 'test-key-1';
            const limit = { maxRequests: 5, windowMs: 60000 };

            for (let i = 0; i < 5; i++) {
                const result = checkRateLimit(key, limit);
                expect(result.success).toBe(true);
                expect(result.remaining).toBe(4 - i);
            }
        });

        it('should block requests over limit', () => {
            const key = 'test-key-2';
            const limit = { maxRequests: 3, windowMs: 60000 };

            // Use up the limit
            for (let i = 0; i < 3; i++) {
                checkRateLimit(key, limit);
            }

            // Next request should be blocked
            const result = checkRateLimit(key, limit);
            expect(result.success).toBe(false);
            expect(result.remaining).toBe(0);
        });

        it('should reset after window expires', () => {
            const key = 'test-key-3';
            const limit = { maxRequests: 2, windowMs: 1000 };

            // Use up the limit
            checkRateLimit(key, limit);
            checkRateLimit(key, limit);

            // Should be blocked
            expect(checkRateLimit(key, limit).success).toBe(false);

            // Advance time past window
            vi.advanceTimersByTime(1001);

            // Should be allowed again
            expect(checkRateLimit(key, limit).success).toBe(true);
        });
    });

    describe('getClientIP', () => {
        it('should extract IP from x-forwarded-for header', () => {
            const request = new Request('http://localhost', {
                headers: {
                    'x-forwarded-for': '192.168.1.1, 10.0.0.1',
                },
            });

            expect(getClientIP(request)).toBe('10.0.0.1');
        });

        it('should return unknown for missing headers', () => {
            const request = new Request('http://localhost');
            expect(getClientIP(request)).toBe('unknown');
        });

        it('prefers the Railway x-real-ip contract over spoofable alternates', () => {
            const request = new Request('http://localhost', {
                headers: {
                    'x-real-ip': '203.0.113.10',
                    'x-client-ip': '198.51.100.20',
                    'fly-client-ip': '198.51.100.21',
                },
            });

            expect(getClientIP(request)).toBe('203.0.113.10');
        });

        it('does not trust alternate client IP headers by themselves', () => {
            const request = new Request('http://localhost', {
                headers: {
                    'x-client-ip': '198.51.100.20',
                    'fly-client-ip': '198.51.100.21',
                },
            });

            expect(getClientIP(request)).toBe('unknown');
        });
    });

    describe('throttle keys', () => {
        it('keeps an IPv4 address and unknown as they are', () => {
            expect(throttleKeyForIP('203.0.113.10')).toBe('203.0.113.10');
            expect(throttleKeyForIP('unknown')).toBe('unknown');
        });

        it('counts every address in one IPv6 /64 as one client', () => {
            const keys = ['2001:db8::1', '2001:db8::ffff:2', '2001:0db8:0000:0000:1234:5678:9abc:def0', '2001:db8:0:0::']
                .map(throttleKeyForIP);

            expect(new Set(keys)).toEqual(new Set(['2001:db8:0:0::/64']));
        });

        it('keeps different IPv6 /64 networks apart', () => {
            expect(throttleKeyForIP('2001:db8:0:1::1')).toBe('2001:db8:0:1::/64');
            expect(throttleKeyForIP('2001:db8:0:2::1')).toBe('2001:db8:0:2::/64');
            expect(throttleKeyForIP('::1')).toBe('0:0:0:0::/64');
            expect(throttleKeyForIP('fe80:1:2:3:4::')).toBe('fe80:1:2:3::/64');
        });

        it('derives the key from the same client address as getClientIP', () => {
            const request = new Request('http://localhost', { headers: { 'x-real-ip': '2001:DB8::42' } });

            expect(getClientIP(request)).toBe('2001:db8::42');
            expect(getClientThrottleKey(request)).toBe('2001:db8:0:0::/64');
        });
    });

    describe('rateLimits presets', () => {
        it('should have correct auth limits', () => {
            expect(rateLimits.auth.maxRequests).toBe(5);
            expect(rateLimits.auth.windowMs).toBe(60000);
        });

        it('should have correct api limits', () => {
            expect(rateLimits.api.maxRequests).toBe(30);
        });

        it('should have correct sensitive limits', () => {
            expect(rateLimits.sensitive.maxRequests).toBe(10);
        });
    });

    describe('InMemoryRateLimitStore bounds and cleanup', () => {
        it('caps entry count under an IP flood by evicting the oldest active entries', () => {
            const store = new InMemoryRateLimitStore(3);
            const limit = { maxRequests: 2, windowMs: 60_000 };
            const now = 1_000;

            store.check('ip-1', limit, now);
            store.check('ip-1', limit, now);
            expect(store.check('ip-1', limit, now).success).toBe(false);

            store.check('ip-2', limit, now);
            store.check('ip-3', limit, now);
            expect(store.size).toBe(3);

            // Adding a 4th distinct key must stay within capacity and evict oldest (ip-1)
            store.check('ip-4', limit, now);
            expect(store.size).toBe(3);

            // ip-2 and ip-3 are still tracked
            expect(store.check('ip-2', limit, now).remaining).toBe(0);
            expect(store.check('ip-3', limit, now).remaining).toBe(0);

            // Flood with 50 distinct keys; size must never exceed capacity
            for (let i = 5; i < 55; i++) {
                store.check(`ip-${i}`, limit, now);
                expect(store.size).toBeLessThanOrEqual(3);
            }
            expect(store.size).toBe(3);
        });

        it('evicts expired entries before evicting active entries when full', () => {
            const store = new InMemoryRateLimitStore(3, 0);
            const shortLimit = { maxRequests: 1, windowMs: 1_000 };
            const longLimit = { maxRequests: 1, windowMs: 60_000 };

            store.check('active-oldest', longLimit, 1_000);
            store.check('expired-1', shortLimit, 1_000);
            store.check('expired-2', shortLimit, 1_000);
            expect(store.size).toBe(3);

            // Advance past shortLimit window so expired-1 and expired-2 expire
            store.check('new-key', longLimit, 2_500);

            expect(store.size).toBe(2);
            // active-oldest should still be blocked because expired keys were pruned first
            expect(store.check('active-oldest', longLimit, 2_500).success).toBe(false);
        });

        it('refreshes insertion order when an expired key starts a new window', () => {
            const store = new InMemoryRateLimitStore(2, 0);
            const limit = { maxRequests: 1, windowMs: 1_000 };

            store.check('key-a', limit, 1_000);
            store.check('key-b', { maxRequests: 1, windowMs: 60_000 }, 1_000);

            // key-a expires and is refreshed at t=2_500, making key-b the oldest entry
            store.check('key-a', { maxRequests: 1, windowMs: 60_000 }, 2_500);

            // Inserting key-c should evict key-b (oldest), keeping key-a active
            store.check('key-c', { maxRequests: 1, windowMs: 60_000 }, 2_500);

            expect(store.size).toBe(2);
            expect(store.check('key-a', { maxRequests: 1, windowMs: 60_000 }, 2_500).success).toBe(false);
        });

        it('prunes only expired entries and returns the removed count', () => {
            const store = new InMemoryRateLimitStore(10);

            store.check('short', { maxRequests: 5, windowMs: 500 }, 1_000);
            store.check('long', { maxRequests: 5, windowMs: 10_000 }, 1_000);

            expect(store.pruneExpired(1_500)).toBe(1);
            expect(store.size).toBe(1);
            expect(store.check('long', { maxRequests: 5, windowMs: 10_000 }, 1_500).remaining).toBe(3);
        });

        it('isolates capacity per namespace so high-cardinality traffic cannot evict sensitive buckets', () => {
            const store = new InMemoryRateLimitStore(10, 0, 3);
            const limit = { maxRequests: 1, windowMs: 60_000 };
            const now = 1_000;

            // Exhaust sensitive buckets across different namespaces
            expect(store.check('slip:user-1', limit, now).success).toBe(true);
            expect(store.check('slip:user-1', limit, now).success).toBe(false);
            expect(store.check('enroll:user-2', limit, now).success).toBe(true);
            expect(store.check('enroll:user-2', limit, now).success).toBe(false);
            expect(store.check('contact:203.0.113.5', limit, now).success).toBe(true);
            expect(store.check('contact:203.0.113.5', limit, now).success).toBe(false);

            // Flood public courses namespace with 50 distinct IPs
            for (let i = 0; i < 50; i++) {
                store.check(`courses:198.51.100.${i}`, limit, now);
                expect(store.namespaceSize('courses')).toBeLessThanOrEqual(3);
                expect(store.size).toBeLessThanOrEqual(10);
            }

            // Sensitive buckets remain intact and still rate-limited
            expect(store.check('slip:user-1', limit, now).success).toBe(false);
            expect(store.check('enroll:user-2', limit, now).success).toBe(false);
            expect(store.check('contact:203.0.113.5', limit, now).success).toBe(false);
            expect(store.namespaceSize('courses')).toBe(3);
        });

        it('evicts from the largest namespace when total capacity is reached across namespaces', () => {
            const store = new InMemoryRateLimitStore(5, 0, 4);
            const limit = { maxRequests: 1, windowMs: 60_000 };
            const now = 1_000;

            store.check('slip:user-1', limit, now);
            store.check('courses:ip-1', limit, now);
            store.check('courses:ip-2', limit, now);
            store.check('courses:ip-3', limit, now);
            store.check('courses:ip-4', limit, now);
            expect(store.size).toBe(5);

            // Adding a new namespace entry exceeds total capacity (5) and must evict from courses (size 4), not slip (size 1)
            store.check('enroll:user-2', limit, now);
            expect(store.size).toBe(5);
            expect(store.namespaceSize('courses')).toBe(3);
            expect(store.check('slip:user-1', limit, now).success).toBe(false);
        });

        it('rejects invalid constructor arguments', () => {
            expect(() => new InMemoryRateLimitStore(0)).toThrow(RangeError);
            expect(() => new InMemoryRateLimitStore(-1)).toThrow(RangeError);
            expect(() => new InMemoryRateLimitStore(1.5)).toThrow(RangeError);
            expect(() => new InMemoryRateLimitStore(10, -1)).toThrow(RangeError);
            expect(() => new InMemoryRateLimitStore(10, 0, 0)).toThrow(RangeError);
            expect(() => new InMemoryRateLimitStore(10, 0, 11)).toThrow(RangeError);
        });
    });

    describe('cleanup timer and response', () => {
        it('calls unref() on the periodic cleanup interval so it does not keep Node alive', async () => {
            vi.useRealTimers();
            vi.resetModules();

            const unrefSpy = vi.fn();
            const fakeTimer = { unref: unrefSpy } as unknown as ReturnType<typeof setInterval>;
            const setIntervalSpy = vi.spyOn(globalThis, 'setInterval').mockReturnValue(fakeTimer);

            try {
                await import('@/lib/security/rate-limit');
                expect(setIntervalSpy).toHaveBeenCalledTimes(1);
                expect(unrefSpy).toHaveBeenCalledTimes(1);
            } finally {
                setIntervalSpy.mockRestore();
            }
        });

        it('clamps Retry-After to at least 1 second in rateLimitResponse', async () => {
            vi.setSystemTime(new Date('2026-01-01T00:00:10.000Z'));

            const response = rateLimitResponse(Date.now() - 5_000);
            expect(response.status).toBe(429);
            expect(response.headers.get('Retry-After')).toBe('1');
            const body = await response.json();
            expect(body.retryAfter).toBe(1);
        });
    });
});

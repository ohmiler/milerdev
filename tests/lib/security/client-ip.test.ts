import { describe, expect, it } from 'vitest';
import {
    getClientIP,
    getClientIPFromHeaders,
    getClientThrottleKey,
    getClientThrottleKeyFromHeaders,
    throttleKeyForIP,
} from '@/lib/security/client-ip';

describe('client-ip strict IPv4/IPv6 validation and /64 normalization', () => {
    it.each([
        ':1:2:3:4:5:6:7',
        '2001:db8::1::2',
        '2001:db8:::1',
        '1:2:3:4:5:6:7:8:9',
        '2001:db8:zzzz::1',
        '999.0.0.1',
        '01.02.03.04',
        'not-an-ip',
    ])('rejects malformed IP %s without producing NaN throttle keys', (malformed) => {
        const headers = new Headers({ 'x-real-ip': malformed });

        expect(getClientIPFromHeaders(headers)).toBe('unknown');
        expect(getClientThrottleKeyFromHeaders(headers)).toBe('unknown');
        expect(throttleKeyForIP(malformed)).toBe('unknown');
        expect(throttleKeyForIP(malformed)).not.toContain('NaN');
    });

    it('skips malformed right-most x-forwarded-for values and falls back to the next valid hop', () => {
        const request = new Request('http://localhost', {
            headers: {
                'x-forwarded-for': '198.51.100.7, :1:2:3:4:5:6:7, 2001:db8::1::2',
            },
        });

        expect(getClientIP(request)).toBe('198.51.100.7');
        expect(getClientThrottleKey(request)).toBe('198.51.100.7');
    });

    it('normalizes valid compressed, bracketed, IPv4-mapped, and IPv4-embedded IPv6 addresses cleanly', () => {
        expect(getClientIPFromHeaders(new Headers({ 'x-real-ip': '[2001:DB8::1]:443' }))).toBe('2001:db8::1');
        expect(getClientThrottleKeyFromHeaders(new Headers({ 'x-real-ip': '[2001:DB8::1]:443' }))).toBe('2001:db8:0:0::/64');

        expect(getClientIPFromHeaders(new Headers({ 'x-real-ip': '::ffff:203.0.113.10' }))).toBe('203.0.113.10');
        expect(getClientIPFromHeaders(new Headers({ 'x-real-ip': '[::ffff:203.0.113.10]:8443' }))).toBe('203.0.113.10');
        expect(throttleKeyForIP('::ffff:203.0.113.10')).toBe('203.0.113.10');

        expect(getClientIPFromHeaders(new Headers({ 'x-real-ip': '64:ff9b::192.0.2.33' }))).toBe('64:ff9b::192.0.2.33');
        expect(getClientThrottleKeyFromHeaders(new Headers({ 'x-real-ip': '64:ff9b::192.0.2.33' }))).toBe('64:ff9b:0:0::/64');
        expect(throttleKeyForIP('2001:db8::192.0.2.33')).toBe('2001:db8:0:0::/64');
        expect(throttleKeyForIP('::ffff:c000:0280')).toBe('0:0:0:0::/64');
    });

    it('ignores cf-connecting-ip unless Cloudflare header trust is active (spoof protection on Railway)', () => {
        const headers = new Headers({
            'cf-connecting-ip': '198.51.100.99',
            'x-real-ip': '203.0.113.10',
        });

        expect(getClientIPFromHeaders(headers)).toBe('203.0.113.10');
        expect(getClientIPFromHeaders(headers, { trustCloudflareHeader: false })).toBe('203.0.113.10');
        expect(getClientIPFromHeaders(headers, { trustCloudflareHeader: true })).toBe('198.51.100.99');
        expect(getClientThrottleKeyFromHeaders(headers, { trustCloudflareHeader: true })).toBe('198.51.100.99');
    });

    it('trusts cf-connecting-ip when running on Cloudflare Workers or TRUST_CF_CONNECTING_IP=true', () => {
        const headers = new Headers({
            'cf-connecting-ip': '2001:db8:abcd::42',
            'x-real-ip': '203.0.113.10',
        });

        const previous = process.env.TRUST_CF_CONNECTING_IP;
        process.env.TRUST_CF_CONNECTING_IP = 'true';
        try {
            expect(getClientIPFromHeaders(headers)).toBe('2001:db8:abcd::42');
            expect(getClientThrottleKeyFromHeaders(headers)).toBe('2001:db8:abcd:0::/64');
        } finally {
            if (previous === undefined) delete process.env.TRUST_CF_CONNECTING_IP;
            else process.env.TRUST_CF_CONNECTING_IP = previous;
        }
    });
});

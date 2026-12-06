import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as bunnyStream from '@/lib/bunny/stream';
import {
    extractBunnyVideoId,
    extractBunnyVideoInfo,
    generateSignedVideoUrl,
    isBunnyVideo,
} from '@/lib/bunny/stream';

const SAMPLE_GUID = 'b7bdef9b-1234-4567-89ab-cdef01234567';
const ENV_KEYS = [
    'BUNNY_LIBRARY_ID',
    'BUNNY_STREAM_TOKEN_KEY',
    'BUNNY_API_KEY',
    'BUNNY_CDN_HOSTNAME',
] as const;

describe('bunny stream signing and URL validation', () => {
    const originalEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

    beforeEach(() => {
        for (const key of ENV_KEYS) {
            originalEnv[key] = process.env[key];
            delete process.env[key];
        }
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-06T00:00:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
        for (const key of ENV_KEYS) {
            if (originalEnv[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = originalEnv[key];
            }
        }
    });

    it('does not expose removed direct-url or upload helpers', () => {
        expect('generateDirectVideoUrl' in bunnyStream).toBe(false);
        expect('createVideoUpload' in bunnyStream).toBe(false);
    });

    describe('generateSignedVideoUrl', () => {
        it('reads env lazily and computes the expected SHA-256 signed embed URL', () => {
            process.env.BUNNY_LIBRARY_ID = '592809';
            process.env.BUNNY_STREAM_TOKEN_KEY = 'stream-secret-token';

            const url = generateSignedVideoUrl(SAMPLE_GUID, 1800, '592809');
            const parsed = new URL(url);
            const expectedExpires = Math.floor(Date.now() / 1000) + 1800;
            const expectedToken = crypto
                .createHash('sha256')
                .update(`stream-secret-token${SAMPLE_GUID}${expectedExpires}`)
                .digest('hex');

            expect(parsed.origin).toBe('https://iframe.mediadelivery.net');
            expect(parsed.pathname).toBe(`/embed/592809/${SAMPLE_GUID}`);
            expect(parsed.searchParams.get('expires')).toBe(String(expectedExpires));
            expect(parsed.searchParams.get('token')).toBe(expectedToken);
        });

        it('fails closed when BUNNY_STREAM_TOKEN_KEY is missing even if BUNNY_API_KEY is set', () => {
            process.env.BUNNY_LIBRARY_ID = '592809';
            process.env.BUNNY_API_KEY = 'should-never-be-used-for-signing';

            expect(() => generateSignedVideoUrl(SAMPLE_GUID)).toThrow(/BUNNY_STREAM_TOKEN_KEY/);
        });

        it('fails closed when BUNNY_LIBRARY_ID is missing or non-numeric', () => {
            process.env.BUNNY_STREAM_TOKEN_KEY = 'stream-secret-token';
            expect(() => generateSignedVideoUrl(SAMPLE_GUID)).toThrow(/BUNNY_LIBRARY_ID/);

            process.env.BUNNY_LIBRARY_ID = '592809/../../evil';
            expect(() => generateSignedVideoUrl(SAMPLE_GUID)).toThrow(/BUNNY_LIBRARY_ID/);
        });

        it('rejects a foreign libraryIdOverride instead of signing another library with production key', () => {
            process.env.BUNNY_LIBRARY_ID = '592809';
            process.env.BUNNY_STREAM_TOKEN_KEY = 'stream-secret-token';

            expect(() => generateSignedVideoUrl(SAMPLE_GUID, 3600, '999999')).toThrow(/library ID/i);
        });

        it('rejects non-GUID video IDs and non-positive expiration durations', () => {
            process.env.BUNNY_LIBRARY_ID = '592809';
            process.env.BUNNY_STREAM_TOKEN_KEY = 'stream-secret-token';

            expect(() => generateSignedVideoUrl('../other-video')).toThrow(/video ID/i);
            expect(() => generateSignedVideoUrl('------------------------------------')).toThrow(/video ID/i);
            expect(() => generateSignedVideoUrl(SAMPLE_GUID, 0)).toThrow(/expiration/i);
            expect(() => generateSignedVideoUrl(SAMPLE_GUID, -60)).toThrow(/expiration/i);
            expect(() => generateSignedVideoUrl(SAMPLE_GUID, Number.NaN)).toThrow(/expiration/i);
        });
    });

    describe('isBunnyVideo', () => {
        it.each([
            SAMPLE_GUID,
            `  ${SAMPLE_GUID}  `,
            `https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}`,
            `https://iframe.mediadelivery.net/play/592809/${SAMPLE_GUID}`,
            `https://video.bunnycdn.com/play/592809/${SAMPLE_GUID}`,
            `https://vz-abc123.b-cdn.net/${SAMPLE_GUID}/playlist.m3u8`,
        ])('accepts valid Bunny reference %s', (candidate) => {
            expect(isBunnyVideo(candidate)).toBe(true);
        });

        it('accepts configured BUNNY_CDN_HOSTNAME', () => {
            process.env.BUNNY_CDN_HOSTNAME = 'videos.milerdev.com';
            expect(isBunnyVideo(`https://videos.milerdev.com/${SAMPLE_GUID}/playlist.m3u8`)).toBe(true);
            expect(isBunnyVideo(`https://other.milerdev.com/${SAMPLE_GUID}/playlist.m3u8`)).toBe(false);
        });

        it.each([
            '',
            '   ',
            '------------------------------------',
            `https://evil.example.com/?ref=mediadelivery.net&v=${SAMPLE_GUID}`,
            `https://evil.example.com/mediadelivery.net/embed/592809/${SAMPLE_GUID}`,
            `https://mediadelivery.net.evil.example/embed/592809/${SAMPLE_GUID}`,
            `https://evilbunnycdn.com/play/592809/${SAMPLE_GUID}`,
            `https://evilb-cdn.net/${SAMPLE_GUID}/playlist.m3u8`,
            `https://b-cdn.net/${SAMPLE_GUID}/playlist.m3u8`,
            `http://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}`,
            `https://user:pass@iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}`,
            `https://iframe.mediadelivery.net:8443/embed/592809/${SAMPLE_GUID}`,
            'javascript:mediadelivery.net',
            'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        ])('rejects spoofed or non-Bunny URL %s', (candidate) => {
            expect(isBunnyVideo(candidate)).toBe(false);
        });
    });

    describe('extractBunnyVideoInfo & extractBunnyVideoId', () => {
        it('extracts GUID from raw GUID, matching mediadelivery embed/play, video.bunnycdn.com, and *.b-cdn.net URLs', () => {
            process.env.BUNNY_LIBRARY_ID = '592809';

            expect(extractBunnyVideoInfo(SAMPLE_GUID)).toEqual({ videoId: SAMPLE_GUID });
            expect(
                extractBunnyVideoInfo(`https://iframe.mediadelivery.net/embed/592809/${SAMPLE_GUID}`),
            ).toEqual({ libraryId: '592809', videoId: SAMPLE_GUID });
            expect(
                extractBunnyVideoInfo(`https://iframe.mediadelivery.net/play/592809/${SAMPLE_GUID}?autoplay=true`),
            ).toEqual({ libraryId: '592809', videoId: SAMPLE_GUID });
            expect(
                extractBunnyVideoInfo(`https://video.bunnycdn.com/play/592809/${SAMPLE_GUID}`),
            ).toEqual({ libraryId: '592809', videoId: SAMPLE_GUID });
            expect(
                extractBunnyVideoInfo(`https://vz-demo.b-cdn.net/${SAMPLE_GUID}/playlist.m3u8`),
            ).toEqual({ videoId: SAMPLE_GUID });
            expect(extractBunnyVideoId(`https://vz-demo.b-cdn.net/${SAMPLE_GUID}/playlist.m3u8`)).toBe(SAMPLE_GUID);
        });

        it('rejects foreign library IDs when BUNNY_LIBRARY_ID is configured', () => {
            process.env.BUNNY_LIBRARY_ID = '592809';

            expect(
                extractBunnyVideoInfo(`https://iframe.mediadelivery.net/embed/999999/${SAMPLE_GUID}`),
            ).toBeNull();
            expect(
                extractBunnyVideoInfo(`https://video.bunnycdn.com/play/999999/${SAMPLE_GUID}`),
            ).toBeNull();
            expect(
                extractBunnyVideoId(`https://iframe.mediadelivery.net/play/111111/${SAMPLE_GUID}`),
            ).toBeNull();
        });

        it('rejects non-Bunny hosts and GUIDs hidden in query parameters', () => {
            process.env.BUNNY_LIBRARY_ID = '592809';

            expect(
                extractBunnyVideoInfo(`https://evil.example/mediadelivery.net/embed/592809/${SAMPLE_GUID}`),
            ).toBeNull();
            expect(
                extractBunnyVideoInfo(`https://vz-demo.b-cdn.net/playlist.m3u8?guid=${SAMPLE_GUID}`),
            ).toBeNull();
            expect(
                extractBunnyVideoInfo(`https://iframe.mediadelivery.net/other/592809/${SAMPLE_GUID}`),
            ).toBeNull();
        });
    });
});

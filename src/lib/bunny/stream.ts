import 'server-only';

import crypto from "crypto";
import { parseBunnyHostname } from "@/lib/media/bunny-hosts";

const BUNNY_GUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const BUNNY_EMBED_OR_PLAY_PATH_RE = /^\/(?:embed|play)\/([0-9]+)\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:\/|$)/i;
const VALID_FQDN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const BUNNY_PLAYER_HOSTS = new Set([
    'iframe.mediadelivery.net',
    'video.bunnycdn.com',
]);

export type BunnyVideoInfo = {
    videoId: string;
    libraryId?: string;
};

function getBunnySigningConfig(): { libraryId: string; streamTokenKey: string } {
    const libraryId = process.env.BUNNY_LIBRARY_ID?.trim();
    if (!libraryId || !/^[0-9]+$/.test(libraryId)) {
        throw new Error('Missing or invalid BUNNY_LIBRARY_ID environment variable');
    }

    const streamTokenKey = process.env.BUNNY_STREAM_TOKEN_KEY?.trim();
    if (!streamTokenKey) {
        throw new Error('Missing BUNNY_STREAM_TOKEN_KEY environment variable');
    }

    return { libraryId, streamTokenKey };
}

function isAllowedBunnyVideoHostname(hostname: string): boolean {
    const normalized = hostname.toLowerCase();
    if (BUNNY_PLAYER_HOSTS.has(normalized)) {
        return true;
    }

    if (
        normalized.endsWith('.b-cdn.net')
        && normalized.length > '.b-cdn.net'.length
        && VALID_FQDN_RE.test(normalized)
    ) {
        return true;
    }

    const configuredCdnHost = parseBunnyHostname(process.env.BUNNY_CDN_HOSTNAME);
    return configuredCdnHost !== null && normalized === configuredCdnHost;
}

function parseBunnyHttpsUrl(input: string): URL | null {
    try {
        const parsed = new URL(input);
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

/**
 * Generate a signed URL for Bunny.net video streaming.
 * Reads BUNNY_LIBRARY_ID and BUNNY_STREAM_TOKEN_KEY lazily and fails closed if missing.
 */
export function generateSignedVideoUrl(
    videoId: string,
    expiresInSeconds: number = 3600,
    libraryIdOverride?: string
): string {
    const { libraryId, streamTokenKey } = getBunnySigningConfig();
    const normalizedVideoId = videoId.trim();
    if (!BUNNY_GUID_RE.test(normalizedVideoId)) {
        throw new Error('Invalid Bunny video ID');
    }
    if (!Number.isFinite(expiresInSeconds) || expiresInSeconds <= 0) {
        throw new Error('Invalid Bunny signed URL expiration');
    }

    const normalizedOverride = libraryIdOverride?.trim();
    if (normalizedOverride && normalizedOverride !== libraryId) {
        throw new Error('Bunny video library ID does not match configured BUNNY_LIBRARY_ID');
    }

    const expires = Math.floor(Date.now() / 1000) + Math.floor(expiresInSeconds);
    const baseUrl = `https://iframe.mediadelivery.net/embed/${libraryId}/${normalizedVideoId}`;

    const hashableString = streamTokenKey + normalizedVideoId + expires;
    const token = crypto.createHash("sha256").update(hashableString).digest("hex");

    return `${baseUrl}?token=${token}&expires=${expires}`;
}

/**
 * Extract Bunny.net video GUID from various URL formats.
 * Supports: embed URL, play URL, CDN URL, or raw GUID.
 */
export function extractBunnyVideoId(input: string): string | null {
    return extractBunnyVideoInfo(input)?.videoId ?? null;
}

/**
 * Extract Bunny.net video information from validated Bunny URLs or a raw GUID.
 * Rejects non-Bunny hosts and foreign library IDs when BUNNY_LIBRARY_ID is configured.
 */
export function extractBunnyVideoInfo(input: string): BunnyVideoInfo | null {
    const value = input.trim();
    if (!value) return null;

    if (BUNNY_GUID_RE.test(value)) {
        return { videoId: value };
    }

    const parsed = parseBunnyHttpsUrl(value);
    if (!parsed) return null;

    const hostname = parsed.hostname.toLowerCase();
    if (!isAllowedBunnyVideoHostname(hostname)) {
        return null;
    }

    if (BUNNY_PLAYER_HOSTS.has(hostname)) {
        const embedOrPlayMatch = parsed.pathname.match(BUNNY_EMBED_OR_PLAY_PATH_RE);
        if (!embedOrPlayMatch) {
            return null;
        }

        const extractedLibraryId = embedOrPlayMatch[1];
        const videoId = embedOrPlayMatch[2];
        const configuredLibraryId = process.env.BUNNY_LIBRARY_ID?.trim();
        if (configuredLibraryId && extractedLibraryId !== configuredLibraryId) {
            return null;
        }

        return {
            libraryId: extractedLibraryId,
            videoId,
        };
    }

    const segments = parsed.pathname.split('/').filter(Boolean);
    const guidSegment = segments.find((segment) => BUNNY_GUID_RE.test(segment));
    return guidSegment ? { videoId: guidSegment } : null;
}

/**
 * Check if a video URL or GUID belongs to an allowed Bunny.net video host.
 */
export function isBunnyVideo(url: string): boolean {
    const value = url.trim();
    if (!value) return false;

    if (BUNNY_GUID_RE.test(value)) {
        return true;
    }

    const parsed = parseBunnyHttpsUrl(value);
    if (!parsed) return false;

    return isAllowedBunnyVideoHostname(parsed.hostname);
}

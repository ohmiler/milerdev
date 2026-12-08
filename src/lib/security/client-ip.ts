import { isIP } from 'node:net';

function isValidIPv4(ip: string): boolean {
    return isIP(ip) === 4;
}

function isValidIPv6(ip: string): boolean {
    return isIP(ip) === 6;
}

function extractMappedIPv4(ip: string): string | null {
    const lower = ip.toLowerCase();
    if (!lower.startsWith('::ffff:')) return null;
    const mapped = lower.slice(7);
    return isValidIPv4(mapped) ? mapped : null;
}

function normalizeIP(raw: string | null | undefined): string | null {
    if (!raw) return null;

    const value = raw.trim().replace(/^for=/i, '').replace(/^"|"$/g, '');
    if (!value || value.toLowerCase() === 'unknown') return null;

    const bracketedIPv6 = value.match(/^\[([0-9a-fA-F:.]+)\](?::\d+)?$/);
    const withoutBrackets = bracketedIPv6 ? bracketedIPv6[1] : value;
    const ipv4WithPort = withoutBrackets.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/);
    let candidate = ipv4WithPort ? ipv4WithPort[1] : withoutBrackets;

    const mappedIPv4 = extractMappedIPv4(candidate);
    if (mappedIPv4) return mappedIPv4;

    if (isValidIPv4(candidate)) return candidate;

    candidate = candidate.toLowerCase();
    return isValidIPv6(candidate) ? candidate : null;
}

export interface ClientIPOptions {
    trustCloudflareHeader?: boolean;
}

export function isCloudflareWorkersRuntime(): boolean {
    return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

export function shouldTrustCloudflareIPHeader(
    env: Readonly<Record<string, string | undefined>> = process.env
): boolean {
    return isCloudflareWorkersRuntime() || env.TRUST_CF_CONNECTING_IP?.trim().toLowerCase() === 'true';
}

export function getClientIPFromHeaders(
    headers: Pick<Headers, 'get'>,
    options?: ClientIPOptions
): string {
    // Cloudflare Workers and explicitly Cloudflare-fronted deployments set CF-Connecting-IP at the edge.
    // Ignore it on direct non-Cloudflare origins so callers cannot spoof it to bypass IP rate limits.
    const trustCloudflare = options?.trustCloudflareHeader ?? shouldTrustCloudflareIPHeader();
    if (trustCloudflare) {
        const cfIP = normalizeIP(headers.get('cf-connecting-ip'));
        if (cfIP) return cfIP;
    }

    // Railway and the documented reverse-proxy topology supply X-Real-IP.
    const directIP = normalizeIP(headers.get('x-real-ip'));
    if (directIP) return directIP;

    // A trusted reverse proxy appends its own hop. Use only the right-most valid value.
    const forwarded = headers.get('x-forwarded-for');
    if (forwarded) {
        const forwardedParts = forwarded
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean);

        for (let index = forwardedParts.length - 1; index >= 0; index -= 1) {
            const ip = normalizeIP(forwardedParts[index]);
            if (ip) return ip;
        }
    }

    return 'unknown';
}

export function getClientIP(request: Request, options?: ClientIPOptions): string {
    return getClientIPFromHeaders(request.headers, options);
}

function expandIPv6(ip: string): string[] {
    const lower = ip.toLowerCase();
    let normalized = lower;

    // Convert any embedded trailing dotted-quad IPv4 (e.g. 64:ff9b::192.0.2.33) into two 16-bit hex groups.
    const lastColon = lower.lastIndexOf(':');
    const trailingSegment = lastColon >= 0 ? lower.slice(lastColon + 1) : '';
    if (trailingSegment.includes('.') && isValidIPv4(trailingSegment)) {
        const octets = trailingSegment.split('.').map(Number);
        const high = ((octets[0] << 8) | octets[1]).toString(16);
        const low = ((octets[2] << 8) | octets[3]).toString(16);
        normalized = `${lower.slice(0, lastColon)}:${high}:${low}`;
    }

    const [head, tail] = normalized.split('::');
    const headGroups = head ? head.split(':') : [];
    if (tail === undefined) return headGroups;
    const tailGroups = tail ? tail.split(':') : [];
    const zeros = Array<string>(Math.max(0, 8 - headGroups.length - tailGroups.length)).fill('0');
    return [...headGroups, ...zeros, ...tailGroups];
}

/**
 * What a throttle counts against for this client address. An IPv6 host is usually given a whole
 * /64, so counting each address would hand it 2^64 fresh buckets; it counts per /64 instead.
 * IPv4 addresses and 'unknown' are returned unchanged. Logs keep the full address (getClientIP).
 */
export function throttleKeyForIP(ip: string): string {
    if (ip === 'unknown') return 'unknown';

    const version = isIP(ip);
    if (version === 4) return ip;
    if (version !== 6) return 'unknown';

    const mappedIPv4 = extractMappedIPv4(ip);
    if (mappedIPv4) return mappedIPv4;

    const network = expandIPv6(ip).slice(0, 4).map((group) => parseInt(group, 16).toString(16));
    return `${network.join(':')}::/64`;
}

export function getClientThrottleKeyFromHeaders(
    headers: Pick<Headers, 'get'>,
    options?: ClientIPOptions
): string {
    return throttleKeyForIP(getClientIPFromHeaders(headers, options));
}

export function getClientThrottleKey(request: Request, options?: ClientIPOptions): string {
    return getClientThrottleKeyFromHeaders(request.headers, options);
}

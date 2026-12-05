export type EmbedVideoType = 'youtube' | 'vimeo' | 'bunny' | 'unknown';

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

const VIMEO_HOSTS = new Set([
  'vimeo.com',
  'www.vimeo.com',
  'player.vimeo.com',
]);

const BUNNY_EMBED_HOSTS = new Set([
  'iframe.mediadelivery.net',
  'video.bunnycdn.com',
]);

const BUNNY_RAW_GUID_RE = /^[a-f0-9-]{36}$/i;
const BUNNY_EMBED_OR_PLAY_RE = /mediadelivery\.net\/(?:embed|play)\/[0-9]+\/[a-f0-9-]{36}/i;
const BUNNY_GUID_IN_TEXT_RE = /([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/i;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const VIMEO_ID_RE = /^\d+$/;
const VIMEO_HASH_RE = /^[A-Za-z0-9]+$/;
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

function isBunnyHost(hostname: string): boolean {
  return (
    BUNNY_EMBED_HOSTS.has(hostname)
    || hostname.endsWith('.b-cdn.net')
    || hostname.endsWith('.bunny.net')
    || hostname.endsWith('.bunnycdn.com')
  );
}

function parseHttpUrl(input: string, allowImplicitHttps = false): URL | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  } else if (!SCHEME_RE.test(candidate)) {
    if (!allowImplicitHttps || candidate.startsWith('/') || /\s/.test(candidate)) {
      return null;
    }
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractYouTubeVideoId(input: string): string | null {
  const parsed = parseHttpUrl(input, true);
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  const segments = parsed.pathname.split('/').filter(Boolean);
  let candidate: string | null = null;

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    candidate = segments[0] ?? null;
  } else if (segments[0] === 'watch') {
    candidate = parsed.searchParams.get('v');
  } else if (
    segments[0] === 'embed'
    || segments[0] === 'v'
    || segments[0] === 'shorts'
    || segments[0] === 'live'
  ) {
    candidate = segments[1] ?? null;
  }

  if (!candidate) return null;
  const cleaned = candidate.trim();
  return YOUTUBE_ID_RE.test(cleaned) ? cleaned : null;
}

export function extractVimeoVideoInfo(input: string): { videoId: string; hash?: string } | null {
  const parsed = parseHttpUrl(input, true);
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase();
  if (!VIMEO_HOSTS.has(host)) return null;

  const segments = parsed.pathname.split('/').filter(Boolean);
  let videoId: string | null = null;
  let pathHash: string | undefined;

  if (host === 'player.vimeo.com') {
    if (segments[0] === 'video' && segments[1] && VIMEO_ID_RE.test(segments[1])) {
      videoId = segments[1];
    }
  } else if (segments[0] && VIMEO_ID_RE.test(segments[0])) {
    videoId = segments[0];
    if (segments[1] && VIMEO_HASH_RE.test(segments[1])) {
      pathHash = segments[1];
    }
  } else if (segments[0] === 'video' && segments[1] && VIMEO_ID_RE.test(segments[1])) {
    videoId = segments[1];
    if (segments[2] && VIMEO_HASH_RE.test(segments[2])) {
      pathHash = segments[2];
    }
  } else if (segments[0] === 'manage' && segments[1] === 'videos' && segments[2] && VIMEO_ID_RE.test(segments[2])) {
    videoId = segments[2];
    if (segments[3] && VIMEO_HASH_RE.test(segments[3])) {
      pathHash = segments[3];
    }
  } else {
    for (let index = 0; index < segments.length; index += 1) {
      if (VIMEO_ID_RE.test(segments[index])) {
        videoId = segments[index];
        const next = segments[index + 1];
        if (next && VIMEO_HASH_RE.test(next)) {
          pathHash = next;
        }
        break;
      }
    }
  }

  if (!videoId) return null;

  const queryHash = parsed.searchParams.get('h')?.trim();
  const hash = queryHash && VIMEO_HASH_RE.test(queryHash) ? queryHash : pathHash;
  return hash ? { videoId, hash } : { videoId };
}

export function detectVideoType(rawUrl: string): EmbedVideoType {
  const parsed = parseHttpUrl(rawUrl, true);
  if (!parsed) return 'unknown';

  const host = parsed.hostname.toLowerCase();
  if (YOUTUBE_HOSTS.has(host)) return 'youtube';
  if (VIMEO_HOSTS.has(host)) return 'vimeo';
  if (BUNNY_EMBED_HOSTS.has(host)) return 'bunny';
  return 'unknown';
}

export function resolveVideoEmbedUrl(
  videoId: string,
  libraryId: string | undefined,
  autoplay: boolean,
): string | null {
  const trimmed = videoId.trim();
  if (!trimmed) return null;

  const videoType = detectVideoType(trimmed);

  if (videoType === 'youtube') {
    const youtubeId = extractYouTubeVideoId(trimmed);
    if (!youtubeId) return null;
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeId)}${autoplay ? '?autoplay=1&rel=0' : '?rel=0'}`;
  }

  if (videoType === 'vimeo') {
    const vimeo = extractVimeoVideoInfo(trimmed);
    if (!vimeo) return null;
    const params = new URLSearchParams({ dnt: '1' });
    if (vimeo.hash) params.set('h', vimeo.hash);
    if (autoplay) params.set('autoplay', '1');
    return `https://player.vimeo.com/video/${vimeo.videoId}?${params.toString()}`;
  }

  if (videoType === 'bunny') {
    const parsed = parseHttpUrl(trimmed, true);
    if (!parsed) return null;
    let target = new URL(parsed.toString());

    if (target.pathname.includes('/play/')) {
      target.pathname = target.pathname.replace('/play/', '/embed/');
    } else if (!target.pathname.includes('/embed/')) {
      const match = trimmed.match(BUNNY_GUID_IN_TEXT_RE);
      if (match && libraryId) {
        target = new URL(`https://iframe.mediadelivery.net/embed/${libraryId}/${match[1]}`);
      }
    }

    if (autoplay) {
      target.searchParams.set('autoplay', 'true');
    }
    return target.toString();
  }

  if (BUNNY_RAW_GUID_RE.test(trimmed) && libraryId) {
    return `https://iframe.mediadelivery.net/embed/${libraryId}/${trimmed}${autoplay ? '?autoplay=true' : ''}`;
  }

  if (libraryId && !SCHEME_RE.test(trimmed) && !trimmed.startsWith('/') && !/\s/.test(trimmed)) {
    return `https://iframe.mediadelivery.net/embed/${libraryId}/${trimmed}${autoplay ? '?autoplay=true' : ''}`;
  }

  const explicitUrl = parseHttpUrl(trimmed, false);
  return explicitUrl ? explicitUrl.toString() : null;
}

/**
 * Validates and normalizes an admin-supplied course preview video reference.
 * Accepts Bunny.net URLs/GUIDs, YouTube URLs, and Vimeo URLs only.
 */
export function normalizePreviewVideoUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;

  if (BUNNY_RAW_GUID_RE.test(trimmed)) {
    return trimmed;
  }

  const parsed = parseHttpUrl(trimmed, true);
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase();

  if (YOUTUBE_HOSTS.has(host)) {
    return extractYouTubeVideoId(parsed.toString()) ? parsed.toString() : null;
  }

  if (VIMEO_HOSTS.has(host)) {
    return extractVimeoVideoInfo(parsed.toString()) ? parsed.toString() : null;
  }

  if (isBunnyHost(host)) {
    if (parsed.protocol !== 'https:') return null;
    const normalized = parsed.toString();
    if (BUNNY_EMBED_OR_PLAY_RE.test(normalized) || BUNNY_GUID_IN_TEXT_RE.test(normalized)) {
      return normalized;
    }
    return null;
  }

  return null;
}

export function isBunnyEmbedUrl(rawUrl: string): boolean {
  return detectVideoType(rawUrl) === 'bunny';
}

export function isSignedBunnyUrlExpiring(
  rawUrl: string,
  nowMs: number = Date.now(),
  bufferSeconds: number = 300,
): boolean {
  const parsed = parseHttpUrl(rawUrl, false);
  if (!parsed || !BUNNY_EMBED_HOSTS.has(parsed.hostname.toLowerCase())) {
    return false;
  }

  const expiresParam = parsed.searchParams.get('expires');
  if (!expiresParam || !/^\d+$/.test(expiresParam)) {
    return false;
  }

  const expiresSeconds = Number(expiresParam);
  const nowSeconds = Math.floor(nowMs / 1000);
  return expiresSeconds <= nowSeconds + bufferSeconds;
}

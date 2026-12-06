export function normalizeImageUrl(value: string | null | undefined): string | null {
  const candidate = value?.trim();
  if (!candidate) return null;

  if (candidate.startsWith('/') && !candidate.startsWith('//')) {
    return candidate;
  }

  const normalized = candidate.startsWith('//')
    ? `https:${candidate}`
    : /^https?:\/\//i.test(candidate)
      ? candidate
      : `https://${candidate}`;

  try {
    const url = new URL(normalized);
    return url.protocol === 'http:' || url.protocol === 'https:' ? normalized : null;
  } catch {
    return null;
  }
}

/**
 * Validates that a user- or DB-supplied external link is a well-formed HTTPS URL
 * without embedded credentials before rendering it as an anchor href.
 */
export function toSafeHttpsUrl(value: string | null | undefined): string | null {
  const candidate = value?.trim();
  if (!candidate) return null;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

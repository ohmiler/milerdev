/** The slug in `/courses/<slug>`; null for the catalog, a learning page or any other path. */
export function courseSlugFromReturnPath(returnTo: string): string | null {
  const match = /^\/courses\/([^/]+)\/?$/.exec(returnTo);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

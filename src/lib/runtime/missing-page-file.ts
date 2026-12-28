// A deploy replaces every script and stylesheet of the site at once (ADR 0026). A page that was already open, or that
// loaded while the deploy was going out, can then ask for a file that is gone. The browser may also remember that
// answer for a year, because the asset server marks everything under /_next/static/ as immutable, so a plain reload
// can fail again. These helpers tell that failure from a real error and load the page again with fresh files.

/** What Chrome, Firefox, Safari, Vite and webpack say when a file of the page cannot be loaded. */
const MISSING_FILE = /dynamically imported module|importing a module script failed|unable to preload css|chunkloaderror|loading (?:css )?chunk/i;
const RELOADED_AT = 'milerdev:reloaded-for-missing-file';
/** One automatic reload in this time. If the page fails again, the visitor gets the error screen, not a loop. */
const ONCE_IN_MS = 60_000;
const GIVE_UP_CHECKING_MS = 4_000;

export function isMissingPageFile(error: unknown): boolean {
  return MISSING_FILE.test(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
}

export function mayReloadForMissingFile(): boolean {
  if (typeof window === 'undefined' || navigator.onLine === false) return false;
  try {
    const last = Number(window.sessionStorage.getItem(RELOADED_AT));
    return !last || Date.now() - last > ONCE_IN_MS;
  } catch {
    // Without storage there is no way to count reloads, so the visitor decides.
    return false;
  }
}

export function rememberReloadForMissingFile(): void {
  try {
    window.sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  } catch {
    // mayReloadForMissingFile() already said no.
  }
}

/** The page's own scripts and stylesheets: the one the error names, and all that this page has asked for. */
function pageFiles(error: unknown): string[] {
  const named = String(error).match(/https?:\/\/\S+?\.(?:js|css)/g) ?? [];
  const asked = performance.getEntriesByType('resource').map((entry) => entry.name);
  return [...new Set([...named, ...asked])].filter((url) => (
    url.startsWith(`${window.location.origin}/_next/static/`) && /\.(?:js|css)(?:\?|$)/.test(url)
  ));
}

/** Replaces every "not found" the browser remembers with a fresh answer, then loads the page again. */
export async function reloadWithFreshFiles(error: unknown): Promise<void> {
  const refresh = Promise.all(pageFiles(error).map(async (url) => {
    try {
      const remembered = await fetch(url, { cache: 'force-cache' });
      if (!remembered.ok) await fetch(url, { cache: 'reload' });
    } catch {
      // Still unreachable. The reload shows whether the page works without it.
    }
  }));
  await Promise.race([refresh, new Promise((resolve) => { setTimeout(resolve, GIVE_UP_CHECKING_MS); })]);
  window.location.reload();
}

const GOOGLE_ISSUER = 'https://accounts.google.com';
const GOOGLE_BARE_ISSUER = 'accounts.google.com';

export function normalizeGoogleCallbackIssuer(url: URL): boolean {
    if (!url.pathname.endsWith('/api/auth/callback/google')) return false;

    const issuer = url.searchParams.get('iss');
    if (issuer === GOOGLE_ISSUER) return false;
    if (issuer !== null && issuer !== '' && issuer !== GOOGLE_BARE_ISSUER) return false;

    url.searchParams.set('iss', GOOGLE_ISSUER);
    return true;
}

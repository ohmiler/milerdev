import { describe, expect, it } from 'vitest';

import nextConfig from '../../next.config';

describe('retired sections redirect home', () => {
  it('sends the removed handbook and its chapters to the home page permanently (ADR 0019)', async () => {
    const redirects = await nextConfig.redirects!();

    expect(redirects).toEqual(expect.arrayContaining([
      { source: '/handbook', destination: '/', permanent: true },
      { source: '/handbook/:path*', destination: '/', permanent: true },
    ]));
  });

  it('keeps the retired blog redirects', async () => {
    const redirects = await nextConfig.redirects!();

    expect(redirects).toEqual(expect.arrayContaining([
      { source: '/blog', destination: '/', permanent: true },
      { source: '/blog/:path*', destination: '/', permanent: true },
    ]));
  });

  it('sends the retired /stack showcase page to /about permanently', async () => {
    const redirects = await nextConfig.redirects!();

    expect(redirects).toEqual(expect.arrayContaining([
      { source: '/stack', destination: '/about', permanent: true },
      { source: '/stack/:path*', destination: '/about', permanent: true },
    ]));
  });
});

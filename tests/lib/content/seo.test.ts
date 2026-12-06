import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SITE_URL,
  absoluteUrl,
  buildCourseCatalogJsonLd,
  buildFaqPageJsonLd,
  buildFounderProfileJsonLd,
  buildSiteJsonLd,
  getSiteUrl,
  resolveAbsoluteImageUrl,
  serializeJsonLd,
} from '@/lib/content/seo';
import { CONTACT_EMAIL } from '@/lib/content/contact';
import { FOUNDER } from '@/lib/content/founder';
import robots from '@/app/robots';

describe('SEO helpers', () => {
  it('normalizes the configured site URL to a safe origin', () => {
    expect(getSiteUrl('https://milerdev.com/')).toBe('https://milerdev.com');
    expect(getSiteUrl('http://localhost:3000/some-path')).toBe('http://localhost:3000');
    expect(getSiteUrl('javascript:alert(1)')).toBe(DEFAULT_SITE_URL);
    expect(getSiteUrl('not a URL')).toBe(DEFAULT_SITE_URL);
  });

  it('builds consistent absolute URLs', () => {
    expect(absoluteUrl('/courses/react', 'https://milerdev.com/')).toBe(
      'https://milerdev.com/courses/react',
    );
    expect(absoluteUrl('courses', 'http://localhost:3000')).toBe('http://localhost:3000/courses');
  });

  it('normalizes relative, protocol-relative, bare-host, and absolute image URLs without double-scheme corruption', () => {
    expect(resolveAbsoluteImageUrl('/images/cover.png', 'https://milerdev.com')).toBe(
      'https://milerdev.com/images/cover.png',
    );
    expect(resolveAbsoluteImageUrl('cdn.b-cdn.net/cover.jpg', 'https://milerdev.com')).toBe(
      'https://cdn.b-cdn.net/cover.jpg',
    );
    expect(resolveAbsoluteImageUrl('https://cdn.b-cdn.net/cover.jpg', 'https://milerdev.com')).toBe(
      'https://cdn.b-cdn.net/cover.jpg',
    );
    expect(resolveAbsoluteImageUrl('   ', 'https://milerdev.com')).toBeNull();
    expect(resolveAbsoluteImageUrl(null, 'https://milerdev.com')).toBeNull();
  });

  it('escapes HTML-significant characters in JSON-LD', () => {
    const serialized = serializeJsonLd({ title: '</script><script>alert(1)</script>' });

    expect(serialized).not.toContain('<');
    expect(JSON.parse(serialized)).toEqual({ title: '</script><script>alert(1)</script>' });
  });

  it('links the website schema to the canonical organization with social profiles and contact point', () => {
    const schema = buildSiteJsonLd('https://milerdev.com/');

    expect(schema['@graph'][0]).toMatchObject({
      '@type': 'Organization',
      '@id': 'https://milerdev.com/#organization',
      sameAs: [FOUNDER.youtube, FOUNDER.facebook],
      contactPoint: {
        '@type': 'ContactPoint',
        email: CONTACT_EMAIL,
        contactType: 'customer support',
      },
    });
    expect(schema['@graph'][1]).toMatchObject({
      '@type': 'WebSite',
      publisher: { '@id': 'https://milerdev.com/#organization' },
    });
  });

  it('builds a founder ProfilePage linked to the MilerDev organization', () => {
    const schema = buildFounderProfileJsonLd('https://milerdev.com/');

    expect(schema).toMatchObject({
      '@type': 'ProfilePage',
      url: 'https://milerdev.com/about',
      mainEntity: {
        '@type': 'Person',
        name: FOUNDER.name,
        worksFor: { '@id': 'https://milerdev.com/#organization' },
        sameAs: [FOUNDER.youtube, FOUNDER.facebook],
      },
    });
  });

  it('builds an ordered CollectionPage ItemList for the public course catalog', () => {
    const schema = buildCourseCatalogJsonLd(
      [
        { title: 'HTML & CSS', slug: 'html-css' },
        { title: 'JavaScript', slug: 'javascript' },
      ],
      'https://milerdev.com/',
    );

    expect(schema).toMatchObject({
      '@type': 'CollectionPage',
      url: 'https://milerdev.com/courses',
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: 2,
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            item: {
              '@type': 'Course',
              name: 'HTML & CSS',
              url: 'https://milerdev.com/courses/html-css',
              provider: { '@id': 'https://milerdev.com/#organization' },
            },
          },
          {
            '@type': 'ListItem',
            position: 2,
            item: {
              '@type': 'Course',
              name: 'JavaScript',
              url: 'https://milerdev.com/courses/javascript',
              provider: { '@id': 'https://milerdev.com/#organization' },
            },
          },
        ],
      },
    });
  });

  it('maps visible FAQ answers into FAQPage schema', () => {
    const schema = buildFaqPageJsonLd([{ q: 'เริ่มเรียนอย่างไร?', a: 'เลือกคอร์สแล้วสมัครเรียน' }]);

    expect(schema.mainEntity).toEqual([
      {
        '@type': 'Question',
        name: 'เริ่มเรียนอย่างไร?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'เลือกคอร์สแล้วสมัครเรียน',
        },
      },
    ]);
  });
});

describe('robots policy', () => {
  it('keeps public content crawlable and blocks private or transactional routes', () => {
    const policy = robots();
    const rules = Array.isArray(policy.rules) ? policy.rules[0] : policy.rules;
    const disallow = Array.isArray(rules.disallow) ? rules.disallow : [rules.disallow];

    expect(rules.allow).toBe('/');
    expect(disallow).toEqual(expect.arrayContaining([
      '/admin',
      '/api',
      '/dashboard',
      '/verify-email',
      '/courses/*/learn',
      '/courses/*/payment-success',
      '/bundles/*/payment-success',
    ]));
    expect(policy.sitemap).toBe('https://milerdev.com/sitemap.xml');
  });
});

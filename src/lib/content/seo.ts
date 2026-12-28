import type { Metadata } from 'next';
import { CONTACT_EMAIL } from '@/lib/content/contact';
import { FOUNDER } from '@/lib/content/founder';
import { normalizeImageUrl } from '@/lib/url';

export const DEFAULT_SITE_URL = 'https://milerdev.com';

export function getSiteUrl(rawUrl = process.env.NEXT_PUBLIC_APP_URL): string {
  const candidate = rawUrl?.trim() || DEFAULT_SITE_URL;

  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return DEFAULT_SITE_URL;
    return url.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export const SITE_URL = getSiteUrl();

// Facebook and LINE keep a picture by its address, so a redrawn one needs a new file name to be seen.
export const DEFAULT_OG_IMAGE = {
  url: '/images/brand/share-picture.jpg',
  width: 1200,
  height: 630,
  alt: 'MilerDev เรียนรู้เทคโนโลยี สร้างซอฟต์แวร์ และต่อยอดสู่ธุรกิจในยุค AI',
};

export interface PublicMetadataOptions {
  title: string;
  description: string;
  canonical: string;
  ogTitle?: string;
  ogDescription?: string;
  twitterTitle?: string;
  twitterDescription?: string;
  /** Pass null when a route provides a dynamic ./opengraph-image.tsx file. */
  image?: { url: string; width?: number; height?: number; alt?: string } | null;
  robots?: Metadata['robots'];
}

/**
 * Shared public-page metadata builder so Next.js shallow-merge overrides never drop
 * `og:locale = th_TH`, `siteName`, `summary_large_image`, or the `| MilerDev` title separator.
 */
export function buildPublicMetadata({
  title,
  description,
  canonical,
  ogTitle,
  ogDescription,
  twitterTitle,
  twitterDescription,
  image = DEFAULT_OG_IMAGE,
  robots,
}: PublicMetadataOptions): Metadata {
  const resolvedOgTitle = ogTitle ?? title;
  const resolvedTwitterTitle = twitterTitle ?? `${title} | MilerDev`;
  const resolvedOgImage = image === null
    ? undefined
    : image === DEFAULT_OG_IMAGE
      ? [DEFAULT_OG_IMAGE]
      : [{ url: image.url, width: image.width ?? 1200, height: image.height ?? 630, alt: image.alt ?? title }];
  const resolvedTwitterImages = image === null ? undefined : [image.url];

  return {
    title,
    description,
    alternates: { canonical },
    ...(robots ? { robots } : {}),
    openGraph: {
      type: 'website',
      locale: 'th_TH',
      url: canonical,
      siteName: 'MilerDev',
      title: resolvedOgTitle,
      description: ogDescription ?? description,
      ...(resolvedOgImage ? { images: resolvedOgImage } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: resolvedTwitterTitle,
      description: twitterDescription ?? description,
      ...(resolvedTwitterImages ? { images: resolvedTwitterImages } : {}),
    },
  };
}

export function absoluteUrl(path: string, baseUrl = SITE_URL): string {
  if (/^https?:\/\//i.test(path)) return path;

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return new URL(normalizedPath, `${getSiteUrl(baseUrl)}/`).toString();
}

export function resolveAbsoluteImageUrl(
  value: string | null | undefined,
  baseUrl = SITE_URL,
): string | null {
  const normalized = normalizeImageUrl(value);
  return normalized ? absoluteUrl(normalized, baseUrl) : null;
}

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

export function buildSiteJsonLd(baseUrl = SITE_URL) {
  const siteUrl = getSiteUrl(baseUrl);
  const organizationId = `${siteUrl}/#organization`;
  const websiteId = `${siteUrl}/#website`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organizationId,
        name: 'MilerDev',
        url: siteUrl,
        logo: {
          '@type': 'ImageObject',
          url: `${siteUrl}/milerdev-logo-transparent.png`,
        },
        sameAs: [FOUNDER.youtube, FOUNDER.facebook],
        contactPoint: {
          '@type': 'ContactPoint',
          email: CONTACT_EMAIL,
          contactType: 'customer support',
          availableLanguage: ['th', 'en'],
        },
      },
      {
        '@type': 'WebSite',
        '@id': websiteId,
        name: 'MilerDev',
        url: siteUrl,
        inLanguage: 'th-TH',
        publisher: { '@id': organizationId },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${siteUrl}/courses?search={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
}

export function buildFaqPageJsonLd(items: ReadonlyArray<{ q: string; a: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: 'th-TH',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };
}

export function buildFounderProfileJsonLd(baseUrl = SITE_URL) {
  const siteUrl = getSiteUrl(baseUrl);
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: absoluteUrl('/about', siteUrl),
    inLanguage: 'th-TH',
    mainEntity: {
      '@type': 'Person',
      name: FOUNDER.name,
      jobTitle: FOUNDER.role,
      description: FOUNDER.bio,
      image: absoluteUrl(FOUNDER.photo, siteUrl),
      worksFor: { '@id': `${siteUrl}/#organization` },
      sameAs: [FOUNDER.youtube, FOUNDER.facebook],
    },
  };
}

export function buildCourseCatalogJsonLd(
  items: ReadonlyArray<{ title: string; slug: string }>,
  baseUrl = SITE_URL,
) {
  const siteUrl = getSiteUrl(baseUrl);
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'คอร์สเขียนโปรแกรมออนไลน์ภาษาไทย | MilerDev',
    url: absoluteUrl('/courses', siteUrl),
    inLanguage: 'th-TH',
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: items.length,
      itemListElement: items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'Course',
          name: item.title,
          url: absoluteUrl(`/courses/${item.slug}`, siteUrl),
          provider: { '@id': `${siteUrl}/#organization` },
        },
      })),
    },
  };
}

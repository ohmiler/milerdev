import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ImageResponse } from 'next/og';

import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import { logError } from '@/lib/error-handler';
import { readSale } from '@/lib/sale/read-sale';
import { describeBundleLine, describeSaleName, splitDiscountLabel } from '@/lib/sale/sale-offer';
import { getCachedOgImageResponse, loadGoogleFont, parseThemeColors, toImageDataUri } from '@/lib/sale/share-image';

// ADR 0023: the picture a shared /sale link shows, drawn from today's prices and end date. It repeats the
// page's first screen: the offer on white beside the bundle's covers on navy.
export const alt = 'โปรโมชันคอร์สเขียนเว็บภาษาไทยของ MilerDev';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const dynamic = 'force-dynamic';

// Satori draws this without the site's CSS, so the colours come from the theme tokens in globals.css.
const theme = parseThemeColors(await readFile(join(process.cwd(), 'src/app/globals.css'), 'utf8'));
const ON_COLOUR = 'white';
const MUTED_ON_NAVY = 'rgba(255, 255, 255, 0.75)';

const SALE_OG_CACHE_CONTROL = 'public, max-age=3600, s-maxage=3600';

export default async function Image() {
  return getCachedOgImageResponse(
    'og:sale',
    async () => {
      const { promotion, courses, offer, coverUrls } = await readSale(new Date());
      const label = promotion?.label ?? 'คอร์สเขียนเว็บภาษาไทย';
      const { lead, highlight, rest } = splitDiscountLabel(label);
      const tag = promotion
        ? `${describeSaleName(promotion.endsAt)}${promotion.endsAt ? ` · ถึง ${formatPromotionEnd(promotion.endsAt)}` : ''}`
        : 'MilerDev';
      const bundleLine = offer ? describeBundleLine(offer) : null;
      const lessonCount = courses.reduce((sum, course) => sum + course.decisionFacts.evidence.lessonCount, 0);
      const footer = `${courses.length} คอร์ส · ${lessonCount.toLocaleString('th-TH')} บทเรียน · เรียนได้ตลอดชีพ`;
      const packLine = offer ? `${offer.title} · ${offer.courseCount} คอร์ส` : footer;
      const savings = offer?.savingsRegularFormatted ? `ประหยัด ${offer.savingsRegularFormatted}` : null;
      const regular = offer?.savingsRegularFormatted ? offer.separateRegularFormatted : null;
      const text = ['MilerDev', tag, label, bundleLine ?? '', packLine, offer?.priceFormatted ?? '', savings ?? '', 'ราคาปกติ', regular ?? '', 'milerdev.com/sale'].join(' ');

      const [semibold, bold, covers] = await Promise.all([
        loadGoogleFont('Anuphan', 600, text),
        loadGoogleFont('Anuphan', 700, text),
        Promise.all(coverUrls.slice(0, 4).map((url) => toImageDataUri(url).catch((error) => {
          logError(error, { action: 'sale.share_image.cover_failed' });
          return null;
        }))),
      ]);
      const shownCovers = covers.filter((cover): cover is string => cover !== null);

      return new ImageResponse(
        (
          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', background: theme.background, color: theme.ink, fontFamily: 'Anuphan', padding: '52px 56px 48px 64px', gap: 48 }}>
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', flex: 1.05 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 30, fontWeight: 700 }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: theme.navy, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={theme.linkOnNavy} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M9 10l2 2 4-4" /></svg>
                </div>
                MilerDev
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex' }}>
                  <div style={{ display: 'flex', background: theme.discount, color: ON_COLOUR, borderRadius: 999, padding: '6px 22px', fontSize: 26, fontWeight: 600 }}>{tag}</div>
                </div>
                {highlight ? (
                  <div style={{ display: 'flex', flexDirection: 'column', marginTop: 16 }}>
                    <div style={{ display: 'flex', fontSize: 124, fontWeight: 700, lineHeight: 1.08, color: theme.discount }}>{`${lead}${highlight}`.trim()}</div>
                    <div style={{ display: 'flex', fontSize: 68, fontWeight: 700, lineHeight: 1.22 }}>{rest.trim()}</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', fontSize: 72, fontWeight: 700, lineHeight: 1.2, marginTop: 16 }}>{label}</div>
                )}
                {bundleLine ? <div style={{ display: 'flex', fontSize: 38, fontWeight: 700, marginTop: 12 }}>{bundleLine}</div> : null}
              </div>
              <div style={{ display: 'flex', fontSize: 26, fontWeight: 600, color: theme.muted }}>milerdev.com/sale</div>
            </div>
            {shownCovers.length > 0 ? (
              <div style={{ display: 'flex', flex: 0.95, position: 'relative', paddingTop: 22 }}>
                <div style={{ display: 'flex', flexDirection: 'column', width: '100%', gap: 14, background: theme.navy, color: ON_COLOUR, borderRadius: 28, padding: '34px 20px 22px' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                    {shownCovers.map((cover) => (
                      <img key={cover} src={cover} alt="" width={214} height={120} style={{ borderRadius: 14, objectFit: 'cover' }} />
                    ))}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', fontSize: 18, fontWeight: 600, color: MUTED_ON_NAVY }}>{packLine}</div>
                    {offer ? (
                      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
                        <div style={{ display: 'flex', flexShrink: 0, fontSize: 58, fontWeight: 700, lineHeight: 1.05 }}>{offer.priceFormatted}</div>
                        {regular ? (
                          <div style={{ display: 'flex', flexShrink: 0, gap: 8, paddingBottom: 6, fontSize: 20, fontWeight: 600, color: MUTED_ON_NAVY }}>
                            ราคาปกติ <span style={{ textDecoration: 'line-through' }}>{regular}</span>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
                {savings ? (
                  <div style={{ position: 'absolute', top: 0, right: 24, display: 'flex', background: theme.discount, color: ON_COLOUR, borderRadius: 999, padding: '8px 20px', fontSize: 24, fontWeight: 700 }}>{savings}</div>
                ) : null}
              </div>
            ) : null}
          </div>
        ),
        {
          ...size,
          fonts: [
            { name: 'Anuphan', data: semibold, weight: 600, style: 'normal' },
            { name: 'Anuphan', data: bold, weight: 700, style: 'normal' },
          ],
          headers: { 'Cache-Control': SALE_OG_CACHE_CONTROL },
        },
      );
    },
    { cacheControl: SALE_OG_CACHE_CONTROL },
  );
}

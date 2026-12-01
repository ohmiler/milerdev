import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ImageResponse } from 'next/og';

import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import { logError } from '@/lib/error-handler';
import { readSale } from '@/lib/sale/read-sale';
import { describeBundleLine, describeSaleName, splitDiscountLabel } from '@/lib/sale/sale-offer';
import { loadGoogleFont, parseThemeColors, toImageDataUri } from '@/lib/sale/share-image';

// ADR 0023: the picture a shared /sale link shows, drawn from today's prices and end date.
export const alt = 'โปรโมชันคอร์สเขียนเว็บภาษาไทยของ MilerDev';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const dynamic = 'force-dynamic';

// Satori draws this without the site's CSS, so the colours come from the theme tokens in globals.css.
const theme = parseThemeColors(await readFile(join(process.cwd(), 'src/app/globals.css'), 'utf8'));
const NAVY = theme.navy;
const NAVY_RAISED = theme.navyRaised;
const DISCOUNT = theme.discount;
const DISCOUNT_ON_NAVY = theme.discountOnNavy;
const LINK_ON_NAVY = theme.linkOnNavy;
const WHITE = 'white';
const MUTED_ON_NAVY = 'rgba(255, 255, 255, 0.78)';

export default async function Image() {
  const { promotion, courses, offer, coverUrls } = await readSale(new Date());
  const label = promotion?.label ?? 'คอร์สเขียนเว็บภาษาไทย';
  const { lead, highlight, rest } = splitDiscountLabel(label);
  const tag = promotion
    ? `${describeSaleName(promotion.endsAt)}${promotion.endsAt ? ` · ถึง ${formatPromotionEnd(promotion.endsAt)}` : ''}`
    : 'MilerDev';
  const bundleLine = offer ? describeBundleLine(offer) : null;
  const lessonCount = courses.reduce((sum, course) => sum + course.decisionFacts.evidence.lessonCount, 0);
  const footer = `${courses.length} คอร์ส · ${lessonCount.toLocaleString('th-TH')} บทเรียน · เรียนได้ตลอดชีพ`;
  const text = ['MilerDev', tag, label, bundleLine ?? '', footer, 'milerdev.com/sale'].join(' ');

  const [bold, extraBold, covers] = await Promise.all([
    loadGoogleFont('Prompt', 600, text),
    loadGoogleFont('Prompt', 800, text),
    Promise.all(coverUrls.slice(0, 4).map((url) => toImageDataUri(url).catch((error) => {
      logError(error, { action: 'sale.share_image.cover_failed' });
      return null;
    }))),
  ]);
  const shownCovers = covers.filter((cover): cover is string => cover !== null);

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: NAVY, color: WHITE, fontFamily: 'Prompt', padding: '56px 56px 52px 64px', gap: 44 }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flex: 1.12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 30, fontWeight: 800 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: NAVY_RAISED, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={LINK_ON_NAVY} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M9 10l2 2 4-4" /></svg>
            </div>
            MilerDev
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex' }}>
              <div style={{ display: 'flex', background: DISCOUNT, borderRadius: 999, padding: '6px 22px', fontSize: 26, fontWeight: 600 }}>{tag}</div>
            </div>
            {highlight ? (
              <div style={{ display: 'flex', flexDirection: 'column', marginTop: 18 }}>
                <div style={{ display: 'flex', fontSize: 128, fontWeight: 800, lineHeight: 1.05, color: DISCOUNT_ON_NAVY }}>{`${lead}${highlight}`.trim()}</div>
                <div style={{ display: 'flex', fontSize: 64, fontWeight: 800, lineHeight: 1.25 }}>{rest.trim()}</div>
              </div>
            ) : (
              <div style={{ display: 'flex', fontSize: 72, fontWeight: 800, lineHeight: 1.2, marginTop: 18 }}>{label}</div>
            )}
            {bundleLine ? <div style={{ display: 'flex', fontSize: 36, fontWeight: 600, marginTop: 14, color: MUTED_ON_NAVY }}>{bundleLine}</div> : null}
          </div>
          <div style={{ display: 'flex', fontSize: 26, fontWeight: 600, color: MUTED_ON_NAVY }}>milerdev.com/sale</div>
        </div>
        {shownCovers.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 0.88 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, background: NAVY_RAISED, borderRadius: 24, padding: 18 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                {shownCovers.map((cover) => (
                  <img key={cover} src={cover} alt="" width={202} height={114} style={{ borderRadius: 12, objectFit: 'cover' }} />
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', fontSize: 22, fontWeight: 600, color: MUTED_ON_NAVY }}>{footer}</div>
            </div>
          </div>
        ) : null}
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Prompt', data: bold, weight: 600, style: 'normal' },
        { name: 'Prompt', data: extraBold, weight: 800, style: 'normal' },
      ],
      headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=3600' },
    },
  );
}

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ImageResponse } from 'next/og';

import { HOSTINGER_COUPON } from '@/lib/content/hostinger';
import { getCachedOgImageResponse, loadGoogleFont, parseThemeColors } from '@/lib/sale/share-image';

// The picture a shared /hostinger link shows: the owner's sponsor photo, with the offer in the empty purple
// space the photo leaves on its left.
export const alt = `Hostinger สปอนเซอร์ของ MilerDev พร้อมโค้ด ${HOSTINGER_COUPON.code}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
// Rendered on request like /sale's: the fonts come from Google Fonts, which a build may not reach.
export const dynamic = 'force-dynamic';

// Satori draws this without the site's CSS, so the colours come from the theme tokens in globals.css.
const theme = parseThemeColors(await readFile(join(process.cwd(), 'src/app/globals.css'), 'utf8'));
// A 1200 x 630 JPEG cut from the hero photo: the renderer cannot read WebP.
const photo = `data:image/jpeg;base64,${(await readFile(join(process.cwd(), 'public/sponsors/hostinger/share-background.jpg'))).toString('base64')}`;
const ON_PHOTO = 'white';
const MUTED_ON_PHOTO = 'rgba(255, 255, 255, 0.8)';
const SCRIM = 'linear-gradient(90deg, rgba(0, 0, 0, 0.35) 0%, rgba(0, 0, 0, 0) 55%)';

const HOSTINGER_OG_CACHE_CONTROL = 'public, max-age=86400, s-maxage=86400';

export default async function Image() {
  return getCachedOgImageResponse(
    'og:hostinger',
    async () => {
      // The renderer drops a tone mark stacked on an upper vowel (the ้ of ขึ้น), so these words have none.
      const lines = ['เปิดเว็บของคุณ', 'กับ Hostinger'];
      const text = ['MilerDev', 'สปอนเซอร์', ...lines, 'โค้ด', HOSTINGER_COUPON.code, 'ใช้กับ 12 หรือ 24 เดือน', 'milerdev.com/hostinger'].join(' ');
      const [semibold, bold] = await Promise.all([
        loadGoogleFont('Anuphan', 600, text),
        loadGoogleFont('Anuphan', 700, text),
      ]);

      return new ImageResponse(
        (
          <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', fontFamily: 'Anuphan', color: ON_PHOTO }}>
            <img src={photo} alt="" width={1200} height={630} style={{ position: 'absolute', top: 0, left: 0 }} />
            <div style={{ position: 'absolute', top: 0, left: 0, width: 1200, height: 630, display: 'flex', backgroundImage: SCRIM }} />
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', padding: '52px 0 48px 64px', width: 520 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 30, fontWeight: 700 }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: theme.navy, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={theme.linkOnNavy} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M9 10l2 2 4-4" /></svg>
                </div>
                MilerDev
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex' }}>
                  <div style={{ display: 'flex', border: `2px solid ${MUTED_ON_PHOTO}`, borderRadius: 999, padding: '4px 20px', fontSize: 24, fontWeight: 600 }}>สปอนเซอร์</div>
                </div>
                {lines.map((line) => (
                  <div key={line} style={{ display: 'flex', fontSize: 56, fontWeight: 700, lineHeight: 1.25, marginTop: 8 }}>{line}</div>
                ))}
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 24 }}>
                  <div style={{ display: 'flex', background: ON_PHOTO, color: theme.navy, borderRadius: 16, padding: '8px 22px', fontSize: 34, fontWeight: 700 }}>
                    โค้ด {HOSTINGER_COUPON.code}
                  </div>
                </div>
                <div style={{ display: 'flex', fontSize: 24, fontWeight: 600, color: MUTED_ON_PHOTO, marginTop: 12 }}>ใช้กับ 12 หรือ 24 เดือน</div>
              </div>
              <div style={{ display: 'flex', fontSize: 24, fontWeight: 600, color: MUTED_ON_PHOTO }}>milerdev.com/hostinger</div>
            </div>
          </div>
        ),
        {
          ...size,
          fonts: [
            { name: 'Anuphan', data: semibold, weight: 600, style: 'normal' },
            { name: 'Anuphan', data: bold, weight: 700, style: 'normal' },
          ],
          headers: { 'Cache-Control': HOSTINGER_OG_CACHE_CONTROL },
        },
      );
    },
    { cacheControl: HOSTINGER_OG_CACHE_CONTROL },
  );
}

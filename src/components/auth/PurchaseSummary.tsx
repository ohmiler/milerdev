import CourseCoverImage from '@/components/course/CourseCoverImage';
import { cn } from '@/lib/utils';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import type { PurchaseContext } from '@/lib/courses/purchase-context';

/** What the buyer is paying for, above the sign-in and sign-up forms when they came from a buy button. */
export default function PurchaseSummary({ purchase }: { purchase: PurchaseContext }) {
  const covers = purchase.coverUrls.flatMap((url) => {
    const cover = resolveCoverImage(url);
    return cover ? [cover] : [];
  });
  const grid = covers.length > 1;
  return (
    <section aria-label="รายการที่กำลังซื้อ" className="flex items-center gap-3.5 rounded-2xl border bg-muted p-3">
      {covers.length > 0 ? (
        <div aria-hidden="true" className={cn('w-24 shrink-0 overflow-hidden rounded-lg bg-navy', grid && 'grid grid-cols-2 gap-0.5 p-1')}>
          {covers.map((cover) => (
            <CourseCoverImage
              key={cover.src}
              cover={cover}
              // The product is named beside the covers, so a missing one is a plain tile.
              fallback={<span className={cn('block aspect-video w-full bg-navy-raised', grid && 'rounded-sm')} />}
              alt=""
              width={160}
              height={90}
              sizes="6rem"
              className={cn('aspect-video w-full object-cover', grid && 'rounded-sm')}
            />
          ))}
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="text-caption font-semibold text-muted-foreground">{purchase.detail ? `กำลังซื้อ · ${purchase.detail}` : 'กำลังซื้อ'}</p>
        <p className="font-heading font-semibold leading-snug wrap-anywhere">{purchase.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
          <strong className="font-heading text-base">{purchase.priceFormatted}</strong>
          {purchase.compareFormatted ? <s className="text-muted-foreground">{purchase.compareFormatted}</s> : null}
          {purchase.promotionName ? <span className="rounded-full bg-discount px-2.5 text-caption font-semibold text-discount-foreground">{purchase.promotionName}</span> : null}
        </p>
      </div>
    </section>
  );
}

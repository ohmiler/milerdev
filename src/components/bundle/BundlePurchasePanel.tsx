'use client';

import { CircleCheck } from 'lucide-react';

import { BundleBuyButton, useBundleOwnership } from '@/components/bundle/BundleOwnership';
import BundlePriceSummary from '@/components/bundle/BundlePriceSummary';
import MobileActionBar from '@/components/layout/MobileActionBar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import type { BundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';

const PANEL_ID = 'bundle-action';

type OfferFacts = Pick<BundleDecisionFacts, 'price' | 'actions'>;

/** The bundle page's price and buy button, or the member's access once they have every course. */
export default function BundlePurchasePanel({
  bundleId,
  bundleSlug,
  offer,
  courseCount,
  totalLessons,
}: {
  bundleId: string;
  bundleSlug: string;
  offer: OfferFacts;
  courseCount: number;
  totalLessons: number;
}) {
  const isComplete = useBundleOwnership().ownership.status === 'complete';

  return (
    <aside
      id={PANEL_ID}
      className="scroll-mt-24 lg:sticky lg:top-24"
      aria-label={isComplete ? 'สถานะสิทธิ์เรียนชุดคอร์ส' : 'สรุปและการลงทะเบียนชุดคอร์ส'}
    >
      <Card className="border-border/80 shadow-[var(--academy-shadow-card)] lg:border-0 lg:ring-1 lg:ring-navy-border">
        <CardHeader className="border-b border-border/60 pb-4">
          <CardTitle className="text-xl font-semibold">
            {isComplete ? 'สิทธิ์เรียนชุดคอร์สนี้' : 'เริ่มเส้นทางนี้'}
          </CardTitle>
        </CardHeader>

        <CardContent className="flex flex-col gap-5 pt-5">
          {isComplete ? (
            <Alert variant="success">
              <CircleCheck aria-hidden="true" />
              <AlertTitle>คุณมีสิทธิ์เรียนชุดนี้ครบแล้ว</AlertTitle>
              <AlertDescription>
                เข้าเรียนได้ทั้ง {courseCount} คอร์สในบัญชีของคุณ และรับใบรับรองเมื่อเรียนจบแต่ละคอร์ส
              </AlertDescription>
            </Alert>
          ) : (
            <BundlePriceSummary price={offer.price} />
          )}

          <dl className="divide-y divide-border/60 text-sm tabular-nums [&_div]:flex [&_div]:justify-between [&_div]:gap-4 [&_div]:py-2.5 [&_div:first-child]:pt-0 [&_div:last-child]:pb-0 [&_dt]:text-muted-foreground [&_dd]:font-medium">
            <div><dt>คอร์สทั้งหมด</dt><dd>{courseCount} คอร์ส</dd></div>
            <div><dt>เนื้อหาทั้งหมด</dt><dd>{totalLessons} บทเรียน</dd></div>
            <div><dt>ใบรับรอง</dt><dd>ทุกคอร์ส</dd></div>
            <div><dt>การเข้าถึง</dt><dd>ตลอดชีพ</dd></div>
          </dl>

          <BundleBuyButton bundleId={bundleId} bundleSlug={bundleSlug} price={offer.price} actions={offer.actions} />
        </CardContent>
        {!isComplete ? (
          <CardFooter className="border-t border-border/60 pt-4">
            <p className="text-center text-caption leading-5 text-muted-foreground text-balance">
              ตรวจสอบคอร์สและยอดชำระก่อนยืนยัน ระบบจะเปิดสิทธิ์หลังการชำระเงินได้รับการตรวจสอบแล้ว
            </p>
          </CardFooter>
        ) : null}
      </Card>
    </aside>
  );
}

/** The phone shortcut to the panel above, or to the member's learning once they have every course. */
export function BundlePurchaseBar({ offer }: { offer: OfferFacts }) {
  const isComplete = useBundleOwnership().ownership.status === 'complete';
  if (isComplete) {
    return (
      <MobileActionBar
        targetId={PANEL_ID}
        summary="คุณมีสิทธิ์เรียนชุดนี้แล้ว"
        actionLabel={offer.actions.complete.label}
        href={offer.actions.complete.href}
        hiddenFrom="lg"
      />
    );
  }
  if (offer.actions.acquisition.kind === 'unavailable') return null;
  return (
    <MobileActionBar
      targetId={PANEL_ID}
      summary={offer.price.isFree ? 'ฟรี' : offer.price.bundleFormatted}
      hint={offer.price.comparison.label}
      actionLabel={offer.actions.acquisition.label}
      href={`#${PANEL_ID}`}
      hiddenFrom="lg"
    />
  );
}

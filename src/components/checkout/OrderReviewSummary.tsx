import type { OrderReview } from '@/lib/commerce/order-review';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function formatOrderAmount(amount: string | number) {
  return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount));
}

export default function OrderReviewSummary({ review }: { review: OrderReview }) {
  return (
    <Card size="sm" className="border-border/70 bg-muted shadow-none">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <CardTitle>{review.target.type === 'bundle' ? 'ตรวจสอบรายการชุดคอร์ส' : 'ตรวจสอบรายการคอร์ส'}</CardTitle>
            <CardDescription className="mt-1 break-words">{review.target.title}</CardDescription>
          </div>
          {review.discount ? (
            <Badge variant="discount" className="h-auto max-w-full shrink-0 whitespace-normal py-0.5 text-left tabular-nums">
              {review.discount.label}
            </Badge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-3">
        <dl className="grid gap-2.5 text-sm tabular-nums [&>div]:flex [&>div]:flex-wrap [&>div]:justify-between [&>div]:gap-2 [&_dd]:min-w-0 [&_dd]:break-words [&_dd]:tabular-nums">
          {review.comparison ? (
            <div>
              <dt className="text-muted-foreground">ซื้อแยกวันนี้</dt>
              <dd className="text-muted-foreground line-through">{formatOrderAmount(review.comparison.separate)}</dd>
            </div>
          ) : null}
          {review.discount ? (
            <>
              <div>
                <dt className="text-muted-foreground">ราคาปกติ</dt>
                <dd className="text-muted-foreground line-through">{formatOrderAmount(review.discount.regularAmount)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">ส่วนลดโปรโมชั่น</dt>
                <dd className="font-medium text-success">-{formatOrderAmount(review.discount.savingsAmount)}</dd>
              </div>
            </>
          ) : null}
          <div className={review.comparison || review.discount ? 'border-t border-border/70 pt-2.5' : undefined}>
            <dt className="font-medium">ยอดชำระ (THB)</dt>
            <dd><strong className="text-base font-semibold">{formatOrderAmount(review.price.amountDue)}</strong></dd>
          </div>
        </dl>
        {review.comparison ? <p className="text-sm tabular-nums">{review.comparison.label}</p> : null}
        <p className="text-sm text-muted-foreground">{review.access.description}</p>
      </CardContent>
    </Card>
  );
}

'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { HOSTINGER_COUPON } from '@/lib/content/hostinger';
import { cn } from '@/lib/utils';

type CopyState = 'idle' | 'copied' | 'failed';

/**
 * The owner's Hostinger coupon with a copy button. `card` also names it and says which plan lengths it works
 * with, `inverse` on navy; `inline` is the code and the button alone, for a card that says the rest itself.
 */
export default function CouponCode({
  tone = 'default',
  layout = 'card',
  className,
}: {
  tone?: 'default' | 'inverse';
  layout?: 'card' | 'inline';
  className?: string;
}) {
  const [state, setState] = useState<CopyState>('idle');
  const inverse = tone === 'inverse';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(HOSTINGER_COUPON.code);
      setState('copied');
    } catch {
      setState('failed');
    }
  };

  const status = state === 'copied'
    ? `คัดลอกโค้ด ${HOSTINGER_COUPON.code} แล้ว`
    : state === 'failed' ? `คัดลอกไม่ได้ พิมพ์ ${HOSTINGER_COUPON.code} ในช่องคูปองเองได้เลย` : null;

  if (layout === 'inline') {
    return (
      <div className={cn('flex flex-wrap items-center gap-2.5', className)}>
        <span className="rounded-xl border border-dashed border-muted-foreground/60 px-4.5 py-2.5 font-mono text-lg font-semibold tracking-wider">
          {HOSTINGER_COUPON.code}
        </span>
        <Button type="button" variant="outline" size="lg" onClick={() => void copy()} className="px-4.5">
          {state === 'copied' ? 'คัดลอกแล้ว' : 'คัดลอกโค้ด'}
        </Button>
        <p role="status" className={state === 'failed' ? 'w-full text-sm font-medium' : 'sr-only'}>{status}</p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'w-full max-w-md rounded-2xl border p-4 sm:p-5',
        inverse ? 'border-background/20 bg-background/5' : 'border-hue-violet-fg/20 bg-hue-violet-bg',
        className,
      )}
    >
      <p className={cn('text-sm font-semibold', inverse ? 'text-background/75' : 'text-hue-violet-fg')}>โค้ดส่วนลด Hostinger</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <span className={cn('font-heading text-h3 font-bold tracking-[0.12em]', inverse ? 'text-background' : 'text-foreground')}>
          {HOSTINGER_COUPON.code}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void copy()}
          className={cn(inverse && 'border-background/40 bg-transparent text-background hover:bg-background/10 hover:text-background')}
        >
          {state === 'copied' ? <Check data-icon="inline-start" aria-hidden="true" /> : <Copy data-icon="inline-start" aria-hidden="true" />}
          {state === 'copied' ? 'คัดลอกแล้ว' : 'คัดลอกโค้ด'}
        </Button>
      </div>
      <p className={cn('mt-2 text-sm leading-6', inverse ? 'text-background/75' : 'text-muted-foreground')}>{HOSTINGER_COUPON.terms}</p>
      <p role="status" className={cn(state === 'failed' ? 'mt-2 text-sm font-medium' : 'sr-only', inverse ? 'text-background' : 'text-foreground')}>
        {status}
      </p>
    </div>
  );
}

import { cn } from '@/lib/utils';
import { WORDMARK } from './wordmark-paths';

/**
 * The MILERDE> wordmark of the brand banner (ADR 0030): outlines of Nunito Black (SIL OFL 1.1) at the banner's
 * own spacing, plus the chevron, so no font loads for it. "MILER" takes the text colour around it and "DE>" is
 * the brand cyan. It is a picture only: the link or heading around it carries the name "MilerDev".
 * Set the height; the width follows.
 */
export default function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${WORDMARK.width} ${WORDMARK.height}`} width="151" height="22" fill="currentColor" aria-hidden="true" focusable="false" className={cn('h-5.5 w-auto shrink-0', className)}>
      <path d={WORDMARK.miler} />
      <g className="text-(--brand-cyan)">
        <path d={WORDMARK.de} />
        <path d={WORDMARK.chevron} fill="none" stroke="currentColor" strokeWidth={WORDMARK.chevronStroke} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

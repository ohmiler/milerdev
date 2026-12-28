'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const HIDDEN_FROM = {
  md: 'md:hidden',
  lg: 'lg:hidden',
} as const;

type MobileActionBarProps = {
  /** Element that holds the real purchase or enrollment controls. */
  targetId: string;
  summary: string;
  /** The regular price, struck through beside a sale price. */
  regular?: string | null;
  hint?: string | null;
  actionLabel: string;
  /** In-page anchor such as "#course-action", or a route. */
  href: string;
  hiddenFrom: keyof typeof HIDDEN_FROM;
  /** Another element whose own actions make the bar redundant while it is on screen, such as Home's hero buttons. */
  quietWhileVisibleId?: string;
  /** Accessible name for the shortcut region. */
  ariaLabel?: string;
};

/**
 * Display-only shortcut for small screens. It never starts checkout or
 * enrollment itself; it only leads to the controls identified by targetId.
 */
export default function MobileActionBar({
  targetId,
  summary,
  regular = null,
  hint = null,
  actionLabel,
  href,
  hiddenFrom,
  quietWhileVisibleId,
  ariaLabel = 'ทางลัดไปส่วนสมัครเรียน',
}: MobileActionBarProps) {
  const [actionsInView, setActionsInView] = useState<boolean | null>(null);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target || typeof IntersectionObserver === 'undefined') {
      queueMicrotask(() => setActionsInView(false));
      return;
    }
    const quiet = quietWhileVisibleId ? document.getElementById(quietWhileVisibleId) : null;
    // The bar shows only while neither the real controls nor the quieting element is on screen.
    const onScreen = new Map<Element, boolean>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) onScreen.set(entry.target, entry.isIntersecting);
      setActionsInView([...onScreen.values()].some(Boolean));
    });
    observer.observe(target);
    if (quiet) observer.observe(quiet);
    return () => observer.disconnect();
  }, [targetId, quietWhileVisibleId]);

  const visible = actionsInView === false;
  const hideClass = HIDDEN_FROM[hiddenFrom];
  const action = href.startsWith('#')
    ? <a href={href}>{actionLabel}</a>
    : <Link href={href}>{actionLabel}</Link>;

  return (
    <>
      {/* Room for the bar under the footer, in the footer's colour. */}
      <div aria-hidden="true" className={cn('h-24 bg-navy', hideClass)} />
      <section
        aria-label={ariaLabel}
        aria-hidden={!visible}
        inert={!visible}
        className={cn(
          'fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-background/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgba(11,21,38,0.18)] backdrop-blur-md transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none',
          visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-full opacity-0',
          hideClass,
        )}
      >
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline gap-2 tabular-nums">
              <strong className="truncate text-lg leading-8 font-semibold">{summary}</strong>
              {regular ? <del className="shrink-0 text-sm text-muted-foreground">{regular}</del> : null}
            </p>
            {hint ? <span className="block truncate text-caption text-muted-foreground">{hint}</span> : null}
          </div>
          <Button asChild className="shrink-0">{action}</Button>
        </div>
      </section>
    </>
  );
}

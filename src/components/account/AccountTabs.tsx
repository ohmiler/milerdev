'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

// On phones the account menu is a scrolling row and later tabs start off screen,
// so the current tab is brought into view. Only the row scrolls, never the page.
export default function AccountTabs({
  children,
  className,
  wrapperClassName,
  label = 'เมนูบัญชีสมาชิก',
}: {
  children: ReactNode;
  className?: string;
  wrapperClassName?: string;
  label?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const nav = ref.current;
    const wrapper = wrapperRef.current;
    if (!nav) return;

    const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (current && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
    }

    const syncScrollFade = () => {
      if (!wrapper) return;
      const maxScroll = nav.scrollWidth - nav.clientWidth;
      wrapper.dataset.scrollLeft = maxScroll > 1 && nav.scrollLeft > 4 ? 'true' : 'false';
      wrapper.dataset.scrollRight = maxScroll > 1 && nav.scrollLeft < maxScroll - 4 ? 'true' : 'false';
    };

    syncScrollFade();
    nav.addEventListener('scroll', syncScrollFade, { passive: true });
    window.addEventListener('resize', syncScrollFade);
    return () => {
      nav.removeEventListener('scroll', syncScrollFade);
      window.removeEventListener('resize', syncScrollFade);
    };
  }, []);

  return (
    <div ref={wrapperRef} className={cn('group/account-tabs relative', wrapperClassName)}>
      <nav ref={ref} aria-label={label} className={className}>
        {children}
      </nav>
      <div
        aria-hidden="true"
        data-account-tabs-fade="left"
        className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-muted via-muted/85 to-transparent opacity-0 transition-opacity duration-150 group-data-[scroll-left=true]/account-tabs:opacity-100 lg:hidden"
      />
      <div
        aria-hidden="true"
        data-account-tabs-fade="right"
        className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-muted via-muted/85 to-transparent opacity-0 transition-opacity duration-150 group-data-[scroll-right=true]/account-tabs:opacity-100 lg:hidden"
      />
    </div>
  );
}

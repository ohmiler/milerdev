'use client';

import { useEffect, useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface CourseSectionItem {
  id: string;
  label: string;
  count?: number;
}

interface CourseSectionNavProps {
  items: CourseSectionItem[];
}

/**
 * Table of contents for the course page (ADR 0022). It stays in normal document flow rather than
 * sticking to the top; plain in-page links keep working without JavaScript, and on the client
 * IntersectionObserver highlights the section currently in view.
 */
export default function CourseSectionNav({ items }: CourseSectionNavProps) {
  const [activeId, setActiveId] = useState<string | null>(items[0]?.id ?? null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const wrapper = wrapperRef.current;
    if (!scroller || !wrapper) return;

    const syncScrollFade = () => {
      const maxScroll = scroller.scrollWidth - scroller.clientWidth;
      wrapper.dataset.scrollLeft = maxScroll > 2 && scroller.scrollLeft > 4 ? 'true' : 'false';
      wrapper.dataset.scrollRight = maxScroll > 2 && scroller.scrollLeft < maxScroll - 4 ? 'true' : 'false';
    };

    syncScrollFade();
    scroller.addEventListener('scroll', syncScrollFade, { passive: true });
    window.addEventListener('resize', syncScrollFade);
    return () => {
      scroller.removeEventListener('scroll', syncScrollFade);
      window.removeEventListener('resize', syncScrollFade);
    };
  }, [items]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || items.length === 0) return;

    const elements = items
      .map((item) => document.getElementById(item.id))
      .filter((element): element is HTMLElement => element !== null);
    if (elements.length === 0) return;

    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const firstVisible = items.find((item) => visible.has(item.id));
        if (firstVisible) setActiveId(firstVisible.id);
      },
      { rootMargin: '-20% 0px -65% 0px', threshold: 0 },
    );

    for (const element of elements) observer.observe(element);
    return () => observer.disconnect();
  }, [items]);

  return (
    <nav
      className="-mx-4 border-b bg-background px-4 sm:mx-0 sm:px-0"
      aria-label="ส่วนต่าง ๆ ของคอร์ส"
    >
      <div ref={wrapperRef} className="group/section-nav relative">
        <div ref={scrollerRef} className="no-scrollbar overflow-x-auto">
          <ul className="flex min-w-max gap-3.5 pr-6 sm:gap-7 sm:pr-0">
            {items.map((item) => {
              const active = activeId === item.id;
              return (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    aria-current={active ? 'location' : undefined}
                    onClick={() => setActiveId(item.id)}
                    className={cn(
                      'relative inline-flex min-h-13 items-center gap-1.5 font-heading text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset motion-reduce:transition-none sm:gap-2',
                      'after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors motion-reduce:after:transition-none',
                      active
                        ? 'font-semibold text-foreground after:bg-link'
                        : 'font-medium text-muted-foreground hover:text-foreground after:bg-transparent',
                    )}
                  >
                    {item.label}
                    {item.count !== undefined && item.count > 0 && (
                      <Badge variant={active ? 'secondary' : 'outline'} className="tabular-nums">
                        {item.count}
                      </Badge>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
        <div
          aria-hidden="true"
          data-section-nav-fade="left"
          className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-background via-background/85 to-transparent opacity-0 transition-opacity duration-150 group-data-[scroll-left=true]/section-nav:opacity-100 sm:hidden"
        />
        <div
          aria-hidden="true"
          data-section-nav-fade="right"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background via-background/85 to-transparent opacity-0 transition-opacity duration-150 group-data-[scroll-right=true]/section-nav:opacity-100 sm:hidden"
        />
      </div>
    </nav>
  );
}

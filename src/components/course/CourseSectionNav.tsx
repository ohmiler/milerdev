'use client';

import { useEffect, useState } from 'react';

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
 * Sticky table of contents for the course page (ADR 0022). Plain in-page links keep working without
 * JavaScript; on the client, IntersectionObserver highlights the section currently in view.
 */
export default function CourseSectionNav({ items }: CourseSectionNavProps) {
  const [activeId, setActiveId] = useState<string | null>(items[0]?.id ?? null);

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
      className="sticky top-18 z-30 -mx-4 border-b bg-background/85 px-4 backdrop-blur-md supports-[backdrop-filter]:bg-background/80 sm:mx-0 sm:px-0"
      aria-label="ส่วนต่าง ๆ ของคอร์ส"
    >
      <div className="no-scrollbar overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] sm:[mask-image:none]">
        <ul className="flex min-w-max gap-6 pr-8 sm:gap-7 sm:pr-0">
          {items.map((item) => {
            const active = activeId === item.id;
            return (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  aria-current={active ? 'location' : undefined}
                  onClick={() => setActiveId(item.id)}
                  className={cn(
                    'relative inline-flex min-h-13 items-center gap-2 font-heading text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset motion-reduce:transition-none',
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
    </nav>
  );
}

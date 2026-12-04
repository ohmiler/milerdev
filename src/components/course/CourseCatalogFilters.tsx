import Link from 'next/link';
import { Banknote, PlayCircle, Search, X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { cn } from '@/lib/utils';
import {
  buildCourseCatalogHref,
  courseCatalogFormFields,
  type CourseCatalogQuery,
} from '@/lib/courses/catalog-query';

export interface CatalogTopic {
  slug: string;
  name: string;
  count: number;
}

const PRICE_LABELS: Record<string, string> = {
  free: 'ฟรี',
  paid: 'มีค่าใช้จ่าย',
};

const PREVIEW_LABEL = 'มีบทเรียนทดลองฟรี';

/** Search by course title, summary, or topic tag. A GET form works before JavaScript loads, and keeps the other facets. */
export function CourseCatalogSearch({ query }: { query: CourseCatalogQuery }) {
  const clearHref = buildCourseCatalogHref(query, { search: '', page: 1 });

  return (
    <form method="GET" action="/courses" role="search" className="flex w-full items-center gap-2">
      <label htmlFor="course-catalog-search" className="sr-only">ค้นหาคอร์ส</label>
      <InputGroup className="h-12 flex-1 bg-background">
        <InputGroupAddon>
          <Search aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          key={query.search}
          id="course-catalog-search"
          type="search"
          name="search"
          defaultValue={query.search}
          placeholder="ค้นหา เช่น JavaScript, React"
          enterKeyHint="search"
          className="[&::-webkit-search-cancel-button]:appearance-none"
        />
        {query.search ? (
          <InputGroupAddon align="inline-end" className="py-0 pr-0.5">
            <Link
              href={clearHref}
              aria-label="ล้างคำค้น"
              className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <X className="size-4" aria-hidden="true" />
            </Link>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      <Button type="submit" variant="secondary" className="h-12 shrink-0 px-4">
        ค้นหา
      </Button>
      {courseCatalogFormFields(query, 'search').map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
    </form>
  );
}

/**
 * Topic chips built from the tags that published courses carry, so a new topic shows up by itself.
 * Each chip is a link: the filter lives in the URL and works without JavaScript.
 */
export function CourseCatalogTopics({
  query,
  topics,
  total,
}: {
  query: CourseCatalogQuery;
  topics: CatalogTopic[];
  total: number;
}) {
  const chips: CatalogTopic[] = [{ slug: 'all', name: 'ทั้งหมด', count: total }, ...topics];

  return (
    <nav aria-label="หัวข้อคอร์ส" className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex w-max gap-2 pb-1">
        {chips.map((topic) => {
          const active = query.tag === topic.slug;
          return (
            <li key={topic.slug}>
              <Link
                href={buildCourseCatalogHref(query, { tag: topic.slug, page: 1 })}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                  active
                    ? 'border-navy bg-navy text-background'
                    : 'bg-background text-foreground hover:border-link/40 hover:text-link',
                )}
              >
                {/* The name comes from this content, so the visible text stays inside it (WCAG 2.5.3). */}
                {topic.name}{' '}
                <span className={cn('text-caption tabular-nums', active ? 'text-background/80' : 'text-muted-foreground')}>
                  {topic.count}{' '}<span className="sr-only">คอร์ส</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Compact toggle pills for price (`?price=free|paid`) and free preview (`?preview=free`).
 * Clicking an active pill clears that facet back to `all` while keeping all other active filters.
 */
export function CourseCatalogQuickFilters({ query }: { query: CourseCatalogQuery }) {
  const pills = [
    {
      key: 'price-free',
      label: PRICE_LABELS.free,
      active: query.price === 'free',
      href: buildCourseCatalogHref(query, { price: query.price === 'free' ? 'all' : 'free', page: 1 }),
      icon: <Banknote className="size-4 shrink-0" aria-hidden="true" />,
    },
    {
      key: 'price-paid',
      label: PRICE_LABELS.paid,
      active: query.price === 'paid',
      href: buildCourseCatalogHref(query, { price: query.price === 'paid' ? 'all' : 'paid', page: 1 }),
      icon: <Banknote className="size-4 shrink-0" aria-hidden="true" />,
    },
    {
      key: 'preview-free',
      label: 'มีบทเรียนทดลอง',
      active: query.preview === 'free',
      href: buildCourseCatalogHref(query, { preview: query.preview === 'free' ? 'all' : 'free', page: 1 }),
      icon: <PlayCircle className="size-4 shrink-0" aria-hidden="true" />,
    },
  ];

  return (
    <div role="group" aria-label="ตัวกรองราคาและบทเรียนทดลอง" className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-caption font-medium text-muted-foreground">กรองเพิ่มเติม</span>
      {pills.map((pill) => (
        <Link
          key={pill.key}
          href={pill.href}
          aria-current={pill.active ? 'true' : undefined}
          data-active={pill.active ? 'true' : 'false'}
          className={cn(
            'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            pill.active
              ? 'border-navy bg-navy text-background'
              : 'bg-background text-foreground hover:border-link/40 hover:text-link',
          )}
        >
          {pill.icon}
          {pill.label}
        </Link>
      ))}
    </div>
  );
}

/**
 * Removable filters that have no topic chip of their own: the search term, and the price and free-preview
 * filters set via quick filter pills or inbound links such as the dashboard's "ทดลองบทเรียนฟรี".
 */
export function CourseCatalogActiveFilters({
  query,
  className,
}: {
  query: CourseCatalogQuery;
  className?: string;
}) {
  const filters = [
    query.search
      ? {
          key: 'search',
          href: buildCourseCatalogHref(query, { search: '', page: 1 }),
          label: `ลบคำค้น ${query.search}`,
          icon: <Search data-icon="inline-start" aria-hidden="true" />,
          text: `“${query.search}”`,
        }
      : null,
    query.price !== 'all'
      ? {
          key: 'price',
          href: buildCourseCatalogHref(query, { price: 'all', page: 1 }),
          label: `ลบตัวกรองราคา ${PRICE_LABELS[query.price]}`,
          icon: <Banknote data-icon="inline-start" aria-hidden="true" />,
          text: PRICE_LABELS[query.price],
        }
      : null,
    query.preview !== 'all'
      ? {
          key: 'preview',
          href: buildCourseCatalogHref(query, { preview: 'all', page: 1 }),
          label: `ลบตัวกรอง ${PREVIEW_LABEL}`,
          icon: <PlayCircle data-icon="inline-start" aria-hidden="true" />,
          text: PREVIEW_LABEL,
        }
      : null,
  ].filter((filter) => filter !== null);

  if (filters.length === 0) return null;

  return (
    <div role="group" aria-label="ตัวกรองที่เลือก" className={cn('flex flex-wrap items-center gap-2', className)}>
      <span className="mr-1 text-caption font-medium text-muted-foreground">กำลังกรองด้วย</span>
      {filters.map((filter) => (
        <Badge key={filter.key} asChild variant="secondary" className="h-auto min-h-11 gap-1.5 px-3.5 text-sm">
          <Link href={filter.href} aria-label={filter.label}>
            {filter.icon}
            {filter.text}
            <X data-icon="inline-end" aria-hidden="true" />
          </Link>
        </Badge>
      ))}
    </div>
  );
}

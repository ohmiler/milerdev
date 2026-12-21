import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import type { PublishedBundle } from '@/lib/bundles/published-bundles';

/**
 * The bundle on offer, one line above the catalogue, so a visitor sees the best-value offer before the
 * course cards. The full bundle card stays below the list.
 */
export default function CatalogBundleStrip({
  bundle,
  coversEveryCourse,
}: {
  bundle: PublishedBundle;
  coversEveryCourse: boolean;
}) {
  const { price, evidence, actions } = bundle.decisionFacts;

  return (
    <Link
      href={actions.discovery.href}
      className="group flex flex-col gap-3 rounded-2xl bg-navy px-5 py-4 text-navy-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6"
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-semibold text-link-inverse">
          {coversEveryCourse ? 'ครบทุกคอร์สในราคาเดียว' : `${evidence.courseCount} คอร์สในราคาเดียว`}
        </span>
        <span className="font-heading text-lg leading-snug font-semibold">{bundle.title}</span>
      </span>
      <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex items-baseline gap-2 tabular-nums">
          <strong className="font-heading text-2xl font-bold">{price.bundleFormatted}</strong>
          <span className="text-sm text-navy-muted-foreground">ซื้อแยกวันนี้ {price.separateCurrentFormatted}</span>
        </span>
        {price.comparison.kind === 'savings' ? <Badge variant="discount">{price.comparison.label}</Badge> : null}
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-link-inverse">
          ดูชุดคอร์ส
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden="true" />
        </span>
      </span>
    </Link>
  );
}

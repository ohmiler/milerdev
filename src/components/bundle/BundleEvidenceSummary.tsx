import { BookOpen, CirclePlay, Clock, Layers } from 'lucide-react';
import type { BundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { formatCourseDuration } from '@/lib/courses/duration';
import { cn } from '@/lib/utils';

type BundleEvidenceSummaryProps = {
  evidence: BundleDecisionFacts['evidence'];
};

const GRID_COLUMNS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-2 sm:grid-cols-3 max-sm:[&>div:last-child]:col-span-2',
  4: 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4',
};

/** The bundle's size in numbers, on the page's black opening. */
export default function BundleEvidenceSummary({ evidence }: BundleEvidenceSummaryProps) {
  const durationText = formatCourseDuration(evidence.knownDurationSeconds);
  const items = [
    { icon: Layers, label: 'คอร์ส', value: `${evidence.courseCount} คอร์ส` },
    { icon: BookOpen, label: 'บทเรียน', value: `${evidence.totalLessons} บทเรียน` },
    ...(durationText ? [{ icon: Clock, label: 'ระยะเวลา', value: durationText }] : []),
    ...(evidence.freePreviewCount > 0
      ? [{ icon: CirclePlay, label: 'บทเรียนทดลอง', value: `${evidence.freePreviewCount} บท` }]
      : []),
  ];

  return (
    <dl
      className={cn(
        'grid w-full gap-px overflow-hidden rounded-2xl border bg-border',
        GRID_COLUMNS[items.length],
      )}
      aria-label={'ข้อมูลชุดคอร์ส'}
    >
      {items.map(({ icon: Icon, label, value }) => (
        <div key={label} className={'flex min-w-0 flex-col gap-0.5 bg-navy-raised px-4 py-4 sm:px-5'}>
          <Icon className={'mb-1.5 size-[1.125rem] text-link'} aria-hidden="true" />
          <dt className={'order-2 text-sm text-navy-muted-foreground'}>{label}</dt>
          <dd className={'order-1 break-words font-heading text-xl font-semibold tabular-nums'}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

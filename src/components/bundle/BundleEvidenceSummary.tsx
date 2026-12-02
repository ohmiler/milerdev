import type { BundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';
import { formatCourseDuration } from '@/lib/courses/duration';

type BundleEvidenceSummaryProps = {
  evidence: BundleDecisionFacts['evidence'];
};

export default function BundleEvidenceSummary({ evidence }: BundleEvidenceSummaryProps) {
  const durationText = formatCourseDuration(evidence.knownDurationSeconds);
  const items = [
    { label: 'คอร์ส', value: `${evidence.courseCount} คอร์ส` },
    { label: 'บทเรียน', value: `${evidence.totalLessons} บทเรียน` },
    ...(durationText ? [{ label: 'ระยะเวลา', value: durationText }] : []),
    ...(evidence.freePreviewCount > 0
      ? [{ label: 'บททดลอง', value: `ทดลองเรียน ${evidence.freePreviewCount} บท` }]
      : []),
  ];

  return (
    <dl
      className={'grid grid-cols-2 gap-3 lg:grid-cols-4 max-sm:[&>div:last-child:nth-child(odd)]:col-span-2'}
      aria-label={'ข้อมูลชุดคอร์ส'}
    >
      {items.map((item) => (
        <div key={item.label} className={'min-w-0 rounded-xl border bg-background p-4'}>
          <dt className={'text-sm text-muted-foreground'}>{item.label}</dt>
          <dd className={'mt-1 break-words text-lg font-semibold tabular-nums'}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

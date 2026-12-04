import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import type { BundleDecisionFacts } from '@/lib/commerce/bundle-decision-facts';

type BundleCardProps = {
  title: string;
  description: string | null;
  decisionFacts: BundleDecisionFacts;
};

export default function BundleCard({ title, description, decisionFacts }: BundleCardProps) {
  const { comparison } = decisionFacts.price;

  return (
    <Link
      href={decisionFacts.actions.discovery.href}
      className="group block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <Card className="h-full transition-[transform,box-shadow,border-color] duration-200 group-hover:-translate-y-0.5 group-hover:border-link/40 group-hover:shadow-[var(--academy-shadow-card-hover)] motion-reduce:transform-none">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Badge variant="secondary">ชุดคอร์ส · {decisionFacts.evidence.courseCount} คอร์ส</Badge>
            {decisionFacts.readiness === 'preparing' ? (
              <Badge variant="secondary">กำลังเตรียมเนื้อหา</Badge>
            ) : (
              <Badge variant={comparison.kind === 'savings' ? 'discount' : 'outline'}>
                {comparison.label}
              </Badge>
            )}
          </div>
          <CardTitle className="mt-3 text-2xl transition-colors group-hover:text-link">{title}</CardTitle>
          {description ? (
            <p className="line-clamp-2 text-sm leading-6 text-muted-foreground">{description}</p>
          ) : null}
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2 border-y py-4 text-sm">
            {decisionFacts.courses.slice(0, 2).map((course, index) => (
              <p key={course.id} className="tabular-nums">{String(index + 1).padStart(2, '0')} · {course.title}</p>
            ))}
            {decisionFacts.courses.length > 2 ? (
              <p className="text-muted-foreground tabular-nums">+{decisionFacts.courses.length - 2} คอร์ส</p>
            ) : null}
          </div>
        </CardContent>
        <CardFooter className="flex-wrap justify-between gap-4">
          <div className="flex flex-col gap-1">
            <strong className="text-2xl tabular-nums">
              {decisionFacts.price.isFree ? 'ฟรี' : decisionFacts.price.bundleFormatted}
            </strong>
            <span className="text-caption text-muted-foreground tabular-nums">
              ซื้อแยกวันนี้ {decisionFacts.price.separateCurrentFormatted}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-link">
            {decisionFacts.actions.discovery.label}
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden="true" />
          </span>
        </CardFooter>
      </Card>
    </Link>
  );
}

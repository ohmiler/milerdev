import Link from 'next/link';
import { ArrowRight, Check, PlayCircle, Star } from 'lucide-react';

import { Button } from '@/components/ui/button';

const BUYING_FACTS = [
  'ชำระครั้งเดียว เรียนได้ตลอดชีพ',
  'ใบรับรองเมื่อเรียนครบ',
] as const;

/**
 * The hero's actions on the navy hero (ADR 0021). A visitor gets the catalogue, the starting course's
 * first free lesson, and the buying facts led by the verified rating; a learner with a course in progress
 * already has "เรียนต่อ" in the bar above, so the hero steps back to one outlined link. Without a free
 * lesson to open, Home offers none.
 */
export default function HomeHeroActions({
  forVisitor,
  freeLessonHref,
  onSale = false,
  rating = null,
}: {
  forVisitor: boolean;
  freeLessonHref: string | null;
  /** While a promotion runs, the catalogue link says the courses are on sale. */
  onSale?: boolean;
  /** The average and count of every verified review, shown first among the facts. */
  rating?: { averageRating: number; reviewCount: number } | null;
}) {
  return (
    <>
      <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <Button asChild size="hero" variant={forVisitor ? 'hero' : 'heroOutline'}>
          <Link href="/courses">
            {onSale ? 'ดูคอร์สลดราคา' : 'ดูคอร์สทั้งหมด'}
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Link>
        </Button>
        {forVisitor && freeLessonHref ? (
          <Button
            asChild
            size="hero"
            variant="outline"
            className="border-background/40 bg-transparent text-background hover:border-background/70 hover:bg-background/10 hover:text-background"
          >
            <Link href={freeLessonHref}>
              <PlayCircle data-icon="inline-start" aria-hidden="true" />
              ดูบทเรียนแรกฟรี
            </Link>
          </Button>
        ) : null}
      </div>

      {forVisitor ? (
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-background/75">
          {rating ? (
            <li className="flex items-center gap-1.5">
              <Star className="size-4 fill-current text-amber-400" aria-hidden="true" />
              {rating.averageRating.toFixed(1)} จาก {rating.reviewCount} รีวิวที่ยืนยันแล้ว
            </li>
          ) : null}
          {BUYING_FACTS.map((fact) => (
            <li key={fact} className="flex items-center gap-1.5">
              <Check className="size-4 text-link-inverse" aria-hidden="true" />
              {fact}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

import Link from 'next/link';
import { ArrowRight, Check, PlayCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';

const FREE_LESSON_FACT = 'บทเรียนทดลองเปิดดูได้โดยไม่ต้องสมัคร';
const BUYING_FACTS = [
  'ชำระครั้งเดียว เรียนได้ตลอดชีพ',
  'ใบรับรองเมื่อเรียนครบ',
] as const;

/**
 * The hero's actions. A visitor gets the catalogue, the starting course's first free lesson and the buying
 * facts; a learner with a course in progress already has "เรียนต่อ" in the bar above, so the hero steps back
 * to one outlined link. Without a free lesson to open, Home neither offers one nor promises one.
 */
export default function HomeHeroActions({
  forVisitor,
  freeLessonHref,
  onSale = false,
}: {
  forVisitor: boolean;
  freeLessonHref: string | null;
  /** While a promotion runs, the catalogue link says the courses are on sale. */
  onSale?: boolean;
}) {
  const facts = freeLessonHref ? [FREE_LESSON_FACT, ...BUYING_FACTS] : BUYING_FACTS;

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
          <Button asChild size="hero" variant="heroOutline">
            <Link href={freeLessonHref}>
              <PlayCircle data-icon="inline-start" aria-hidden="true" />
              ทดลองบทเรียนฟรี
            </Link>
          </Button>
        ) : null}
      </div>

      {forVisitor ? (
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
          {facts.map((fact) => (
            <li key={fact} className="flex items-center gap-1.5">
              <Check className="size-4 text-link" aria-hidden="true" />
              {fact}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

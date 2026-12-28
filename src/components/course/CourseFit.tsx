import Link from 'next/link';
import { ArrowRight, CircleCheck } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface CourseFitContent {
  learningOutcomes: string[] | null;
  targetAudience: string[] | null;
  prerequisites: string[] | null;
  prerequisiteCourse: { title: string; slug: string } | null;
}

export function hasCourseFitContent(content: CourseFitContent): boolean {
  return Boolean(
    content.learningOutcomes?.length
      || content.targetAudience?.length
      || content.prerequisites?.length
      || content.prerequisiteCourse,
  );
}

// "Responsive Design: ทำเว็บให้..." reads as a title and what it means; a line without one, or a colon
// inside a word such as "10:30", stays whole.
const TITLE_LIMIT = 60;
export function splitOutcome(outcome: string): { title: string; detail: string | null } {
  const match = outcome.match(/^([^:：]+)[:：]\s+(.+)$/);
  if (!match || match[1].trim().length > TITLE_LIMIT) return { title: outcome.trim(), detail: null };
  return { title: match[1].trim(), detail: match[2].trim() };
}

/**
 * What a learner gets, who the course suits and what to know first, as an admin wrote them
 * (ADR 0005, Phase 2; laid out as tiles by ADR 0022). Outcomes sit in their own light grid above a
 * row of two bordered tiles for audience & prerequisites, so odd outcome counts never checkerboard. Both stay
 * light: the page opens black, and dark panels never touch (docs/design/system.md, "Page Patterns").
 * A group without content is left out rather than filled in.
 */
export default function CourseFit({ content }: { content: CourseFitContent }) {
  const { learningOutcomes, targetAudience, prerequisites, prerequisiteCourse } = content;
  const hasOutcomes = Boolean(learningOutcomes?.length);
  const hasTargetAudience = Boolean(targetAudience?.length);
  const showPrerequisites = Boolean(prerequisites?.length || prerequisiteCourse);
  const hasFitRow = hasTargetAudience || showPrerequisites;

  return (
    <div className="flex flex-col gap-3.5">
      {hasOutcomes ? (
        <ul aria-label="สิ่งที่คุณจะได้เรียนรู้" className="grid gap-3.5 sm:grid-cols-2">
          {learningOutcomes!.map((outcome) => {
            const { title, detail } = splitOutcome(outcome);
            return (
              <li key={outcome} className="flex gap-3.5 rounded-2xl bg-muted p-5 leading-7">
                <CircleCheck className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" />
                <div className="min-w-0">
                  <strong className="block font-heading text-base font-semibold">{title}</strong>
                  {detail ? <span className="text-muted-foreground">{detail}</span> : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {hasFitRow ? (
        <ul
          aria-label="ความเหมาะสมและพื้นฐานก่อนเรียน"
          className={cn('grid gap-3.5', hasTargetAudience && showPrerequisites ? 'sm:grid-cols-2' : 'grid-cols-1')}
        >
          {hasTargetAudience ? (
            <li className="rounded-2xl border bg-card p-5 leading-7">
              <h3 className="font-heading text-base font-semibold">เหมาะกับ</h3>
              <ul className="mt-2 grid list-disc gap-1.5 pl-5 text-muted-foreground marker:text-link">
                {targetAudience!.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </li>
          ) : null}
          {showPrerequisites ? (
            <li className="rounded-2xl border bg-card p-5 leading-7">
              <h3 className="font-heading text-base font-semibold">ควรรู้ก่อนเรียน</h3>
              {prerequisites?.length ? (
                <ul className="mt-2 grid list-disc gap-1.5 pl-5 text-muted-foreground marker:text-link">
                  {prerequisites.map((item) => <li key={item}>{item}</li>)}
                </ul>
              ) : null}
              {prerequisiteCourse ? (
                <Link href={`/courses/${prerequisiteCourse.slug}`} className="mt-2 inline-flex items-center gap-1.5 rounded-sm font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                  ยังไม่พร้อม เริ่มที่ {prerequisiteCourse.title}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              ) : null}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

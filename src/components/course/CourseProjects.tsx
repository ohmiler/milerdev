import { Card } from '@/components/ui/card';
import type { CourseChapter } from '@/lib/courses/course-chapters';
import { formatCourseDuration } from '@/lib/courses/duration';
import { cn } from '@/lib/utils';

const GRID_COLUMNS: Record<number, string> = { 1: '', 2: 'md:grid-cols-2', 3: 'md:grid-cols-2 lg:grid-cols-3' };

/** The workshop chapters as the projects a learner builds, each with the lessons it walks through (ADR 0022). */
export default function CourseProjects({ workshops }: { workshops: CourseChapter<{ title: string }>[] }) {
  return (
    <ul className={cn('grid gap-5', GRID_COLUMNS[Math.min(workshops.length, 3)])}>
      {workshops.map((workshop) => {
        const duration = formatCourseDuration(workshop.durationSeconds);
        return (
          <li key={workshop.key}>
            <Card className="h-full gap-3 px-6 py-6">
              <p className="text-sm font-semibold text-link">
                {workshop.items.length} บท{duration ? ` · ${duration}` : ''}
              </p>
              <h3 className="text-h3 font-semibold text-balance">{workshop.title}</h3>
              <ul aria-label={`หัวข้อใน ${workshop.title}`} className="mt-1 flex flex-wrap gap-2">
                {workshop.items.map(({ lesson, index }) => (
                  <li key={index} className="rounded-full bg-muted px-3 py-1 text-caption leading-5 text-foreground">{lesson.title}</li>
                ))}
              </ul>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

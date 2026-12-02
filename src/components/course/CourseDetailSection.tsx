import type { ReactNode } from 'react';

import SectionHeader from '@/components/layout/SectionHeader';
import { cn } from '@/lib/utils';

interface CourseDetailSectionProps {
  id: string;
  title: string;
  eyebrow?: string;
  description?: string;
  /** A short summary of the section, beside the heading from `sm` up. */
  meta?: ReactNode;
  className?: string;
  children: ReactNode;
}

export default function CourseDetailSection({ id, title, eyebrow, description, meta, className, children }: CourseDetailSectionProps) {
  return (
    <section id={id} tabIndex={-1} aria-labelledby={id + '-title'} className={cn('scroll-mt-32 py-12 focus:outline-none lg:py-16', className)}>
      <SectionHeader
        id={id + '-title'}
        title={title}
        eyebrow={eyebrow}
        description={description}
        action={meta ? <p className="text-sm text-muted-foreground">{meta}</p> : undefined}
        className="mb-7 lg:mb-9"
      />
      <div className="min-w-0">{children}</div>
    </section>
  );
}

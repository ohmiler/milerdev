import { Fragment, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * `default` everywhere; Home sets its sections one step larger and bold, with `panel` for a heading inside a
 * dark panel, `closing` for its last band (ADR 0031) and `card` for the small sponsor card (ADR 0028).
 */
const HEADING_SIZE = {
  default: 'text-h2 font-semibold',
  section: 'text-section font-bold',
  panel: 'text-h2 font-bold',
  closing: 'text-display font-bold',
  card: 'text-2xl leading-snug font-bold sm:text-3xl sm:leading-snug',
} as const;

interface SectionHeaderProps {
  /** The heading's id, for the section's aria-labelledby. */
  id: string;
  title: ReactNode;
  eyebrow?: ReactNode;
  description?: ReactNode;
  /** One action that belongs to the whole section, placed beside the heading from `sm` up. */
  action?: ReactNode;
  /** `inverse` on dark surfaces. */
  tone?: 'default' | 'inverse';
  size?: keyof typeof HEADING_SIZE;
  className?: string;
}

/**
 * Thai has no spaces between words, so a browser may wrap a heading mid-phrase. Writers put a space
 * between phrases; keeping each phrase whole makes the heading wrap only there.
 */
function keepPhrasesWhole(title: ReactNode): ReactNode {
  if (typeof title !== 'string') return title;
  return title.split(' ').map((phrase, index) => (
    <Fragment key={index}>
      {index > 0 ? ' ' : null}
      <span className="inline-block">{phrase}</span>
    </Fragment>
  ));
}

/** The heading block of a public page section: one set of sizes, one rhythm, on every page that uses it. */
export default function SectionHeader({
  id,
  title,
  eyebrow,
  description,
  action,
  tone = 'default',
  size = 'default',
  className,
}: SectionHeaderProps) {
  const inverse = tone === 'inverse';

  return (
    <div
      data-section-header=""
      className={cn('flex flex-col gap-5', action && 'sm:flex-row sm:items-end sm:justify-between', className)}
    >
      <div className={size === 'section' ? 'max-w-3xl' : 'max-w-2xl'}>
        {eyebrow ? (
          <p className={cn('flex items-center gap-2 text-sm font-semibold', inverse ? 'text-link-inverse' : 'text-link')}>
            {eyebrow}
          </p>
        ) : null}
        {/* scroll-mt keeps a heading clear of the sticky navbar when a link jumps to it. */}
        <h2 id={id} className={cn('scroll-mt-24 text-balance', HEADING_SIZE[size], eyebrow && (size === 'card' ? 'mt-1' : 'mt-3'))}>
          {keepPhrasesWhole(title)}
        </h2>
        {description ? (
          <p className={cn('mt-3 text-pretty leading-8', size !== 'default' && 'sm:text-lg sm:leading-8', inverse ? 'text-background/75' : 'text-muted-foreground')}>
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

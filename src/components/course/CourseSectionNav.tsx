import { Badge } from '@/components/ui/badge';

interface CourseSectionItem {
  id: string;
  label: string;
  count?: number;
}

interface CourseSectionNavProps {
  items: CourseSectionItem[];
}

/**
 * The course page's table of contents, under the course facts (ADR 0022). Plain in-page links: each
 * section keeps itself clear of the sticky navbar with scroll-margin.
 */
export default function CourseSectionNav({ items }: CourseSectionNavProps) {
  return (
    <nav className="-mx-5 overflow-x-auto border-b px-5 sm:mx-0 sm:px-0" aria-label="ส่วนต่าง ๆ ของคอร์ส">
      <ul className="flex min-w-max gap-6 sm:gap-7">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              className="inline-flex min-h-13 items-center gap-2 font-heading text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30 motion-reduce:transition-none"
            >
              {item.label}
              {item.count !== undefined && item.count > 0 && <Badge variant="outline">{item.count}</Badge>}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

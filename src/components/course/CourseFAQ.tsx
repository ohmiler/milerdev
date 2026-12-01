import Link from 'next/link';

import type { FAQItem } from '@/app/faq/faq-data';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

/** The questions a visitor asks before buying, with the FAQ page's own answers (ADR 0022). */
export default function CourseFAQ({ items }: { items: readonly FAQItem[] }) {
  return (
    <Accordion
      type="single"
      collapsible
      defaultValue="course-faq-1"
      className="rounded-2xl border bg-card text-card-foreground"
    >
      {items.map((item, index) => (
        <AccordionItem key={item.q} value={`course-faq-${index + 1}`}>
          <AccordionTrigger className="p-5 font-heading text-base leading-7 font-medium no-underline hover:no-underline sm:px-6">
            <span>{item.q}</span>
          </AccordionTrigger>
          <AccordionContent className="px-5 pb-5 text-base leading-8 text-muted-foreground sm:px-6">
            <p className="max-w-3xl">
              {item.a}
              {item.link ? (
                <>
                  {' '}
                  <Link href={item.link.href} className="font-semibold text-link underline-offset-4 hover:underline">{item.link.label}</Link>
                </>
              ) : null}
            </p>
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

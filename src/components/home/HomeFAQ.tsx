import Link from 'next/link';
import type { FAQItem } from '@/app/faq/faq-data';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

interface HomeFAQProps {
  items: FAQItem[];
}

/** Home's questions as plain ruled rows on the band, without a card around them (ADR 0028). */
export default function HomeFAQ({ items }: HomeFAQProps) {
  return (
    <Accordion type="single" collapsible className="overflow-visible rounded-none border-0">
      {items.map((item, index) => (
        <AccordionItem key={item.q} value={`home-faq-${index + 1}`} className="border-b border-input data-open:bg-transparent">
          <AccordionTrigger className="min-h-15 items-center rounded-lg px-0 py-4 text-base leading-normal font-semibold no-underline hover:text-link hover:no-underline sm:text-lg sm:leading-normal **:data-[slot=accordion-trigger-icon]:size-5 **:data-[slot=accordion-trigger-icon]:text-link">
            <span>{item.q}</span>
          </AccordionTrigger>
          <AccordionContent className="px-0 pb-5 text-base leading-7 text-muted-foreground sm:pr-9">
            <p>{item.a}</p>
            {item.link ? (
              <Link
                href={item.link.href}
                className="inline-flex min-h-11 items-center font-semibold text-link underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {item.link.label}
              </Link>
            ) : null}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

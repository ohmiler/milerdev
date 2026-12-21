'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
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

export default function HomeFAQ({ items }: HomeFAQProps) {
  return (
    <Accordion
      type="single"
      collapsible
      className="rounded-2xl border border-border/80 bg-card text-card-foreground shadow-[var(--shadow-sm)]"
    >
      {items.map((item, index) => (
        <AccordionItem key={item.q} value={`home-faq-${index + 1}`}>
          <AccordionTrigger className="p-5 text-base leading-7 font-semibold no-underline hover:no-underline sm:p-6">
            <span>{item.q}</span>
          </AccordionTrigger>
          <AccordionContent className="px-5 pb-5 text-sm leading-7 text-muted-foreground sm:px-6 sm:pb-6 sm:text-base">
            <p>{item.a}</p>
            {item.link ? (
              <Link
                href={item.link.href}
                className="mt-3 inline-flex items-center gap-1.5 font-semibold text-link underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {item.link.label}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            ) : null}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

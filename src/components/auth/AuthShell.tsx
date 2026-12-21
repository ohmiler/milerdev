import MainContent from '@/components/layout/MainContent';
import type { ReactNode } from 'react';
import Image from 'next/image';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import type { PurchaseContext } from '@/lib/courses/purchase-context';
import { cn } from '@/lib/utils';
import PurchaseSummary from './PurchaseSummary';

type EvidenceItem = { label: string; text: string };

type AuthShellProps = {
  pageId: string;
  panelTitle: string;
  panelDescription: string;
  contextTitle?: ReactNode;
  contextDescription?: string;
  evidence?: EvidenceItem[];
  children: ReactNode;
  variant?: 'login' | 'register' | 'recovery';
  /** What the buyer came to buy, when the buy button sent them here. */
  purchase?: PurchaseContext | null;
};

export default function AuthShell({
  pageId,
  panelTitle,
  panelDescription,
  contextTitle,
  contextDescription,
  evidence = [],
  children,
  variant = 'login',
  purchase = null,
}: AuthShellProps) {
  const titleId = `${pageId}-title`;
  const contextTitleId = `${pageId}-context-title`;
  const showContextPanel = variant === 'recovery';

  return (
    <>
      <Navbar />
      <MainContent className="bg-muted px-4 py-10 sm:py-16 lg:py-20">
        <div className={cn('mx-auto w-full', showContextPanel ? 'grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,.9fr)_minmax(24rem,1.1fr)]' : 'max-w-lg', variant === 'register' && 'max-w-2xl')}>
          {showContextPanel ? (
            <aside className="order-2 lg:order-1" aria-labelledby={contextTitleId}>
              <Card className="h-full justify-center border-0 bg-navy py-0 text-navy-foreground shadow-[var(--academy-shadow-card)] [background-image:radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-accent)_16%,transparent),transparent_58%)]">
                <CardHeader className="gap-6 p-7 pb-0 sm:p-10 sm:pb-0">
                  <div className="flex items-center gap-3"><Image src="/milerdev-logo-transparent.png" alt="" width={44} height={44} /><span className="font-heading text-lg font-semibold"><span translate="no">MilerDev</span> Learning</span></div>
                  <div>
                    <h2 id={contextTitleId} className="font-heading text-3xl font-medium leading-snug text-navy-foreground sm:text-4xl">{contextTitle}</h2>
                    <CardDescription className="mt-4 text-base leading-7 text-navy-muted-foreground">{contextDescription}</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="px-7 pb-7 sm:px-10 sm:pb-10">
                  <ol className="divide-y divide-navy-border border-y border-navy-border">
                    {evidence.map((item, index) => (
                      <li key={item.label} className="grid grid-cols-[2rem_1fr] gap-4 py-5">
                        <span className="font-mono text-caption text-link-inverse tabular-nums">{String(index + 1).padStart(2, '0')}</span>
                        <div><strong className="text-sm text-navy-foreground">{item.label}</strong><p className="mt-1 text-sm leading-6 text-navy-muted-foreground">{item.text}</p></div>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>
            </aside>
          ) : null}

          <section className={cn(showContextPanel && 'order-1 lg:order-2')} aria-labelledby={titleId}>
            <Card className={cn('h-full justify-center border-border/70 bg-card py-0 shadow-[var(--academy-shadow-card)]', showContextPanel && 'border-0')}>
              <CardHeader className="p-7 pb-0 sm:p-10 sm:pb-0">
                {purchase ? <div className="mb-4"><PurchaseSummary purchase={purchase} /></div> : null}
                <h1 id={titleId} className="font-heading text-3xl font-medium leading-snug text-balance sm:text-4xl">{panelTitle}</h1>
                <CardDescription className="mt-2 text-base leading-7">{panelDescription}</CardDescription>
              </CardHeader>
              <CardContent className="px-7 pb-7 sm:px-10 sm:pb-10">{children}</CardContent>
            </Card>
          </section>
        </div>
      </MainContent>
      <Footer />
    </>
  );
}

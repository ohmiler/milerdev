import MainContent from '@/components/layout/MainContent';
import type { AppSession as Session } from '@/lib/auth/types';
import type { ReactNode } from 'react';
import Link from 'next/link';

import AccountTabs from '@/components/account/AccountTabs';
import Footer from '@/components/layout/Footer';
import Navbar from '@/components/layout/Navbar';
import NavigationBreadcrumbs from '@/components/layout/NavigationBreadcrumbs';
import { ACCOUNT_MENU_LINKS } from '@/components/layout/navigation-config';
import { cn } from '@/lib/utils';
import {
  getAccountDestination,
  type AccountNavigationKey,
} from '@/lib/navigation-model';

interface LearnerAccountShellProps {
  children: ReactNode;
  current: AccountNavigationKey;
  title: ReactNode;
  description: string;
  initialSession?: Session | null;
}

export default function LearnerAccountShell({
  children,
  current,
  title,
  description,
  initialSession,
}: LearnerAccountShellProps) {
  const currentDestination = getAccountDestination(current);
  const breadcrumbs = current === 'dashboard'
    ? [
        { href: '/', label: 'หน้าแรก' },
        { label: currentDestination.label },
      ]
    : [
        { href: '/', label: 'หน้าแรก' },
        { href: '/dashboard', label: 'บัญชีสมาชิก' },
        { label: currentDestination.label },
      ];

  return (
    <>
      <Navbar initialSession={initialSession} />
      <MainContent className="min-h-screen bg-muted py-6 [background-image:radial-gradient(ellipse_at_80%_0%,color-mix(in_srgb,var(--color-accent-soft)_55%,transparent),transparent_48%)] sm:py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Compact on phones so the page's own content starts within the first screen. */}
          <header className="mb-5 border-b border-border/80 pb-5 sm:mb-10 sm:pb-8">
            <NavigationBreadcrumbs className="mb-5 hidden sm:block" items={breadcrumbs} />
            <h1 className="text-h1 font-semibold wrap-anywhere">{title}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:mt-3 sm:text-base sm:leading-7">{description}</p>
          </header>

          <div className="grid grid-cols-1 gap-6 sm:gap-8 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
            {/* A scrollable row of tabs on phones, a side card on wide screens. */}
            <aside className="h-fit min-w-0 lg:sticky lg:top-24 lg:rounded-xl lg:border lg:border-border/80 lg:bg-card lg:p-3 lg:shadow-[var(--shadow-sm)]" aria-label="เมนูบัญชีสมาชิก">
              <p className="hidden px-3 pt-1 pb-2 text-sm font-medium text-muted-foreground lg:block">เมนูบัญชี</p>
              <AccountTabs
                wrapperClassName="-mx-4 sm:-mx-6 lg:mx-0"
                className="no-scrollbar flex gap-2 overflow-x-auto pl-4 pr-12 pb-1 sm:px-6 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 lg:pb-0"
              >
                {ACCOUNT_MENU_LINKS.map((item) => {
                  const isCurrent = item.key === current;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      className={cn(
                        'flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-border/80 bg-card px-4 py-2 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:min-h-10 lg:gap-3 lg:rounded-lg lg:border-0 lg:bg-transparent lg:px-3 lg:py-2.5 [&_svg]:size-4',
                        isCurrent && 'border-link/30 bg-secondary font-semibold text-secondary-foreground hover:bg-secondary lg:bg-secondary',
                      )}
                      aria-current={isCurrent ? 'page' : undefined}
                    >
                      <Icon aria-hidden="true" />
                      {item.label}
                    </Link>
                  );
                })}
              </AccountTabs>
            </aside>
            <div className="min-w-0">{children}</div>
          </div>
        </div>
      </MainContent>
      <Footer />
    </>
  );
}

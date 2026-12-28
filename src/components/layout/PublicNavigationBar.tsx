'use client';

import { useRef, useState } from 'react';
import type { AppSession as Session } from '@/lib/auth/types';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from '@/lib/auth-client';
import { BookOpen, Menu } from 'lucide-react';

import Wordmark from '@/components/brand/Wordmark';
import { Button } from '@/components/ui/button';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { getAccountDestination, getNavigationState, LOGIN_NAVIGATION, REGISTER_NAVIGATION } from '@/lib/navigation-model';
import MobileNavigationPanel from './MobileNavigationPanel';
import { NAV_LINKS } from './navigation-config';
import ReloadAccountButton from './ReloadAccountButton';
import SkipToMainContent from './SkipToMainContent';
import UserNavigationMenus from './UserNavigationMenus';

/** Links on the black bar: white text, with a cyan rule under the page being read. */
const BAR_LINK = 'h-11 text-base font-medium text-foreground hover:border-transparent hover:bg-navy-foreground/10 hover:text-foreground aria-[current=page]:rounded-none aria-[current=page]:bg-transparent aria-[current=page]:text-foreground aria-[current=page]:shadow-[inset_0_-2px_0_var(--brand-cyan)] aria-[current=location]:rounded-none aria-[current=location]:bg-transparent aria-[current=location]:text-foreground aria-[current=location]:shadow-[inset_0_-2px_0_var(--brand-cyan)]';

interface PublicNavigationBarProps {
    initialSession?: Session | null;
    includeSkipLink?: boolean;
    onRequestLogout: (returnFocus: HTMLElement | null) => void;
}

export default function PublicNavigationBar({
    initialSession,
    includeSkipLink = true,
    onRequestLogout,
}: PublicNavigationBarProps) {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const sessionResult = useSession();
    const hasInitialSession = initialSession !== undefined;
    // The server's answer stands in until the browser has one of its own.
    const useInitial = (sessionResult?.status === 'loading' || sessionResult?.status === 'error') && hasInitialSession;
    const session = useInitial
        ? initialSession
        : (sessionResult?.data as Session | null);
    const status = useInitial
        ? (initialSession ? 'authenticated' : 'unauthenticated')
        : (sessionResult?.status ?? 'unauthenticated');
    const pathname = usePathname();
    const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);

    const isAdmin = session?.user?.role === 'admin';
    const learning = getAccountDestination('dashboard');
    const learningState = getNavigationState(pathname, learning);

    const closeMobileMenu = () => setIsMenuOpen(false);
    const requestLogout = (returnFocus: HTMLElement | null) => {
        closeMobileMenu();
        onRequestLogout(returnFocus);
    };

    return (
        <>
            {includeSkipLink ? <SkipToMainContent /> : null}
            <header
                className="sticky top-0 z-40 border-b border-navy-border bg-navy text-foreground"
                data-theme="dark"
                data-surface="public"
            >
                <nav
                    className="mx-auto flex min-h-18 w-full max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 sm:px-6 lg:px-8"
                    aria-label="เมนูหลัก"
                >
                    <Link
                        href="/"
                        className="-mx-1.5 flex min-h-11 shrink-0 items-center rounded-lg px-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-navy"
                        aria-label="MilerDev หน้าแรก"
                        aria-current={pathname === '/' ? 'page' : undefined}
                    >
                        <Wordmark />
                    </Link>

                    <div className="ml-auto hidden flex-wrap items-center gap-1 lg:flex">
                        {NAV_LINKS.map((destination) => {
                            const state = getNavigationState(pathname, destination);
                            return (
                                <Button key={destination.href} asChild variant="navigation" size="sm" className={BAR_LINK}>
                                    <Link href={destination.href} aria-current={state.ariaCurrent}>
                                        {destination.label}
                                    </Link>
                                </Button>
                            );
                        })}
                    </div>

                    <div className="hidden items-center gap-2 lg:flex">
                        {status === 'loading' ? (
                            <div role="status" className="flex items-center gap-2" aria-label="กำลังโหลดข้อมูลผู้ใช้">
                                <Skeleton className="h-11 w-24 rounded-xl" />
                                <Skeleton className="h-11 w-32 rounded-xl" />
                            </div>
                        ) : session ? (
                            <>
                                <Button asChild variant="navigation" size="sm" className={BAR_LINK}>
                                    <Link href={learning.href} aria-current={learningState.ariaCurrent}>
                                        <BookOpen data-icon="inline-start" aria-hidden="true" />
                                        {learning.label}
                                    </Link>
                                </Button>
                                <UserNavigationMenus
                                    session={session}
                                    isAdmin={isAdmin}
                                    pathname={pathname}
                                    onLogout={requestLogout}
                                />
                            </>
                        ) : status === 'error' ? (
                            <ReloadAccountButton onReload={() => void sessionResult.update()} />
                        ) : (
                            <>
                                <Button asChild variant="ghost" className="px-4 text-base font-medium hover:bg-navy-foreground/10 hover:text-foreground">
                                    <Link href={LOGIN_NAVIGATION.href}>{LOGIN_NAVIGATION.label}</Link>
                                </Button>
                                <Button asChild variant="ink" className="text-base">
                                    <Link href={REGISTER_NAVIGATION.href}>{REGISTER_NAVIGATION.label}</Link>
                                </Button>
                            </>
                        )}
                    </div>

                    <Sheet open={isMenuOpen} onOpenChange={setIsMenuOpen}>
                        <SheetTrigger asChild>
                            <Button
                                ref={mobileMenuTriggerRef}
                                type="button"
                                variant="outline"
                                size="icon"
                                className="ml-auto lg:hidden"
                                aria-label="เปิดเมนูหลัก"
                            >
                                <Menu data-icon="inline-start" aria-hidden="true" />
                            </Button>
                        </SheetTrigger>
                        <SheetContent
                            side="right"
                            className="w-[min(92vw,25rem)] p-0 sm:max-w-[25rem]"
                            onCloseAutoFocus={(event) => {
                                event.preventDefault();
                                mobileMenuTriggerRef.current?.focus();
                            }}
                        >
                            <SheetHeader className="border-b py-5 pr-14 pl-6">
                                <SheetTitle className="flex min-h-8 items-center text-left">
                                    <Wordmark className="h-5" />
                                    <span className="sr-only" translate="no">MilerDev</span>
                                </SheetTitle>
                                <SheetDescription className="text-left">
                                    เลือกหน้าที่ต้องการ หรือเข้าสู่พื้นที่เรียนของคุณ
                                </SheetDescription>
                            </SheetHeader>
                            <MobileNavigationPanel
                                session={session}
                                sessionStatus={status}
                                isAdmin={isAdmin}
                                pathname={pathname}
                                onClose={closeMobileMenu}
                                onReloadAccount={() => void sessionResult.update()}
                                onLogout={() => requestLogout(mobileMenuTriggerRef.current)}
                            />
                        </SheetContent>
                    </Sheet>
                </nav>
            </header>
        </>
    );
}

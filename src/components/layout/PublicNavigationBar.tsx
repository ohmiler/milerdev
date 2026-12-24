'use client';

import { useRef, useState } from 'react';
import type { AppSession as Session } from '@/lib/auth/types';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from '@/lib/auth-client';
import { BookOpen, Menu, UserRoundPlus } from 'lucide-react';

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
                className="sticky top-0 z-40 border-b border-border/70 bg-background/95 text-foreground shadow-sm backdrop-blur-md supports-[backdrop-filter]:bg-background/80"
                data-surface="public"
            >
                <nav
                    className="mx-auto flex min-h-18 w-full max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 sm:px-6 lg:px-8"
                    aria-label="เมนูหลัก"
                >
                    <Link
                        href="/"
                        className="group flex shrink-0 items-center gap-2.5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        aria-label="MilerDev หน้าแรก"
                        aria-current={pathname === '/' ? 'page' : undefined}
                    >
                        <Image
                            src="/milerdev-logo-transparent.png"
                            alt=""
                            width={36}
                            height={36}
                            className="size-9 object-contain"
                        />
                        <span
                            className="font-heading text-xl font-bold tracking-tight transition-colors group-hover:text-link motion-reduce:transition-none"
                            translate="no"
                        >
                            MilerDev
                        </span>
                    </Link>

                    <div className="hidden flex-1 flex-wrap items-center justify-center gap-1 lg:flex">
                        {NAV_LINKS.map((destination) => {
                            const state = getNavigationState(pathname, destination);
                            return (
                                <Button key={destination.href} asChild variant="navigation" size="sm">
                                    <Link href={destination.href} aria-current={state.ariaCurrent}>
                                        {destination.label}
                                    </Link>
                                </Button>
                            );
                        })}
                    </div>

                    <div className="ml-auto hidden items-center gap-2 lg:flex">
                        {status === 'loading' ? (
                            <div role="status" className="flex items-center gap-2" aria-label="กำลังโหลดข้อมูลผู้ใช้">
                                <Skeleton className="h-11 w-24 rounded-xl" />
                                <Skeleton className="h-11 w-32 rounded-xl" />
                            </div>
                        ) : session ? (
                            <>
                                <Button asChild variant="navigation" size="sm">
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
                                <Button asChild variant="ghost">
                                    <Link href={LOGIN_NAVIGATION.href}>{LOGIN_NAVIGATION.label}</Link>
                                </Button>
                                <Button asChild variant="ink">
                                    <Link href={REGISTER_NAVIGATION.href}>
                                        <UserRoundPlus data-icon="inline-start" aria-hidden="true" />
                                        {REGISTER_NAVIGATION.label}
                                    </Link>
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
                                <SheetTitle className="flex items-center gap-2.5 text-left">
                                    <Image
                                        src="/milerdev-logo-transparent.png"
                                        alt=""
                                        width={32}
                                        height={32}
                                        className="size-8 object-contain"
                                    />
                                    <span translate="no">MilerDev</span>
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

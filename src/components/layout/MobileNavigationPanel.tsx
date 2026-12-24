'use client';

import type { SessionStatus } from '@/lib/auth-client';
import type { AppSession as Session } from '@/lib/auth/types';
import Link from 'next/link';
import { LogIn, LogOut, ShieldCheck, UserRoundPlus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import {
    ADMIN_NAVIGATION,
    getNavigationState,
    LOGIN_NAVIGATION,
    REGISTER_NAVIGATION,
} from '@/lib/navigation-model';
import {
    ACCOUNT_MENU_LINKS,
    NAV_LINKS,
    UserAvatar,
} from './navigation-config';
import MobileContinueCard from './MobileContinueCard';
import ReloadAccountButton from './ReloadAccountButton';

interface MobileNavigationPanelProps {
    session: Session | null;
    sessionStatus: SessionStatus;
    isAdmin: boolean;
    pathname: string;
    onClose: () => void;
    onReloadAccount: () => void;
    onLogout: () => void;
}

export default function MobileNavigationPanel({
    session,
    sessionStatus,
    isAdmin,
    pathname,
    onClose,
    onReloadAccount,
    onLogout,
}: MobileNavigationPanelProps) {
    const hasMemberSession = sessionStatus === 'authenticated' && session;
    const adminState = getNavigationState(pathname, ADMIN_NAVIGATION);

    return (
        <div className="flex flex-1 flex-col overflow-y-auto p-4">
            {sessionStatus === 'loading' ? (
                <div role="status" className="flex items-center gap-3 px-3 py-4" aria-label="กำลังโหลดเมนูบัญชี">
                    <Skeleton className="size-12 rounded-full" />
                    <span className="grid flex-1 gap-2">
                        <Skeleton className="h-4 w-28" />
                        <Skeleton className="h-3 w-40 max-w-full" />
                    </span>
                </div>
            ) : hasMemberSession ? (
                <div className="flex min-w-0 items-center gap-3 px-3 py-4">
                    <UserAvatar image={session.user?.image} name={session.user?.name} size="lg" />
                    <span className="min-w-0">
                        <strong className="block truncate text-sm font-semibold text-popover-foreground">
                            {session.user?.name || 'ผู้ใช้'}
                        </strong>
                        {session.user?.email && (
                            <span className="block truncate text-caption font-normal text-muted-foreground">
                                {session.user.email}
                            </span>
                        )}
                    </span>
                </div>
            ) : null}

            {hasMemberSession ? (
                <>
                    <nav className="flex flex-col gap-1 py-2" aria-label="เมนูบัญชีสมาชิก">
                        {ACCOUNT_MENU_LINKS.map((destination) => {
                            const state = getNavigationState(pathname, destination);
                            const Icon = destination.icon;
                            return (
                                <Button key={destination.href} asChild variant={state.active ? 'secondary' : 'ghost'} className="w-full justify-start">
                                    <Link href={destination.href} onClick={onClose} aria-current={state.ariaCurrent}>
                                        <Icon data-icon="inline-start" aria-hidden="true" />
                                        {destination.label}
                                    </Link>
                                </Button>
                            );
                        })}
                    </nav>
                    <Separator />
                </>
            ) : null}

            <nav className="flex flex-col gap-1 py-2" aria-label="ลิงก์หลัก">
                {NAV_LINKS.map((destination) => {
                    const state = getNavigationState(pathname, destination);
                    const Icon = destination.icon;
                    return (
                        <Button key={destination.href} asChild variant={state.active ? 'secondary' : 'ghost'} className="w-full justify-start">
                            <Link href={destination.href} onClick={onClose} aria-current={state.ariaCurrent}>
                                <Icon data-icon="inline-start" aria-hidden="true" />
                                {destination.label}
                            </Link>
                        </Button>
                    );
                })}
            </nav>

            {hasMemberSession ? (
                <>
                    <MobileContinueCard onNavigate={onClose} />
                    <Separator />
                    {isAdmin ? (
                        <>
                            <nav className="flex flex-col gap-1 py-2" aria-label="เมนูผู้ดูแล">
                                <Button asChild variant={adminState.active ? 'secondary' : 'ghost'} className="w-full justify-start">
                                    <Link href={ADMIN_NAVIGATION.href} onClick={onClose} aria-current={adminState.ariaCurrent}>
                                        <ShieldCheck data-icon="inline-start" aria-hidden="true" />
                                        {ADMIN_NAVIGATION.label}
                                    </Link>
                                </Button>
                            </nav>
                            <Separator />
                        </>
                    ) : null}
                    {/* Used least, so it reads as a plain row; the confirm dialog still guards it. */}
                    <Button type="button" variant="ghost" className="mt-auto w-full justify-start text-muted-foreground" onClick={onLogout}>
                        <LogOut data-icon="inline-start" aria-hidden="true" />
                        ออกจากระบบ
                    </Button>
                </>
            ) : sessionStatus === 'unauthenticated' ? (
                <div className="grid gap-2 pt-4">
                    <Button asChild variant="outline">
                        <Link href={LOGIN_NAVIGATION.href} onClick={onClose}>
                            <LogIn data-icon="inline-start" aria-hidden="true" />
                            {LOGIN_NAVIGATION.label}
                        </Link>
                    </Button>
                    <Button asChild variant="ink">
                        <Link href={REGISTER_NAVIGATION.href} onClick={onClose}>
                            <UserRoundPlus data-icon="inline-start" aria-hidden="true" />
                            {REGISTER_NAVIGATION.label}
                        </Link>
                    </Button>
                </div>
            ) : sessionStatus === 'error' ? (
                <div className="grid gap-2 pt-4">
                    <ReloadAccountButton onReload={onReloadAccount} />
                </div>
            ) : null}
        </div>
    );
}

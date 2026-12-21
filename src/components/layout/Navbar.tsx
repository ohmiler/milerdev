'use client';

import { useRef, useState } from 'react';
import type { AppSession as Session } from '@/lib/auth/types';
import { signOut } from '@/lib/auth-client';
import PromotionBar from '@/components/promotion/PromotionBar';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import type { SitePromotion } from '@/lib/courses/promotion-display';
import PublicNavigationBar from './PublicNavigationBar';
import SkipToMainContent from './SkipToMainContent';

/**
 * Pages that read the running promotion pass it, and the bar shows above the navigation.
 * Dynamic pages may also pass `initialSession` so guest/member actions render immediately
 * on first paint without a client-side skeleton flash.
 */
export default function Navbar({
    promotion = null,
    initialSession,
}: {
    promotion?: SitePromotion | null;
    initialSession?: Session | null;
}) {
    const [showLogoutDialog, setShowLogoutDialog] = useState(false);
    const logoutReturnFocusRef = useRef<HTMLElement | null>(null);

    return (
        <>
            <SkipToMainContent />
            {promotion ? <PromotionBar promotion={promotion} /> : null}
            <PublicNavigationBar
                initialSession={initialSession}
                includeSkipLink={false}
                onRequestLogout={(returnFocus) => {
                    logoutReturnFocusRef.current = returnFocus;
                    setShowLogoutDialog(true);
                }}
            />
            <ConfirmDialog
                isOpen={showLogoutDialog}
                title="ออกจากระบบ"
                message="คุณต้องการออกจากระบบใช่หรือไม่?"
                onConfirm={() => {
                    signOut({ callbackUrl: '/' });
                    setShowLogoutDialog(false);
                }}
                onCancel={() => setShowLogoutDialog(false)}
                confirmText="ออกจากระบบ"
                cancelText="ยกเลิก"
                returnFocusRef={logoutReturnFocusRef}
            />
        </>
    );
}

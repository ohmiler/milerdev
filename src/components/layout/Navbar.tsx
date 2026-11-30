'use client';

import { useRef, useState } from 'react';
import { signOut } from 'next-auth/react';
import PromotionBar from '@/components/promotion/PromotionBar';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import type { SitePromotion } from '@/lib/courses/promotion-display';
import PublicNavigationBar from './PublicNavigationBar';

/** Pages that read the running promotion pass it, and the bar shows above the navigation. */
export default function Navbar({ promotion = null }: { promotion?: SitePromotion | null }) {
    const [showLogoutDialog, setShowLogoutDialog] = useState(false);
    const logoutReturnFocusRef = useRef<HTMLElement | null>(null);

    return (
        <>
            {promotion ? <PromotionBar promotion={promotion} /> : null}
            <PublicNavigationBar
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

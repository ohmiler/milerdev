'use client';

import { usePathname } from 'next/navigation';
import AdminHeader from '@/components/admin/AdminHeader';
import AdminSidebar from '@/components/admin/AdminSidebar';
import SkipToMainContent from '@/components/layout/SkipToMainContent';
import { MAIN_CONTENT_ID } from '@/lib/navigation-model';

const FULLSCREEN_STUDIO_ROUTE_RE = /^\/admin\/lessons\/[^/]+\/(?:present|slides)(?:\/|$)/;

export function isAdminFullscreenStudioRoute(pathname: string | null | undefined): boolean {
  return Boolean(pathname && FULLSCREEN_STUDIO_ROUTE_RE.test(pathname));
}

interface AdminShellProps {
  userName: string;
  children: React.ReactNode;
}

export default function AdminShell({ userName, children }: AdminShellProps) {
  const pathname = usePathname();

  if (isAdminFullscreenStudioRoute(pathname)) {
    return <>{children}</>;
  }

  return (
    <>
      <SkipToMainContent />
      <div className="relative flex min-h-screen items-stretch">
        <AdminSidebar userName={userName} />

        <div className="min-w-0 flex-1">
          <AdminHeader userName={userName} />

          <main
            id={MAIN_CONTENT_ID}
            tabIndex={-1}
            className="admin-content w-full p-4 focus:outline-none sm:p-6 lg:p-7 xl:p-8"
          >
            <div
              className="admin-route-surface"
              data-admin-route-surface
              data-admin-visual-system="operations-v2"
            >
              {children}
            </div>
          </main>
        </div>
      </div>
    </>
  );
}

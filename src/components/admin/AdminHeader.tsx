'use client';

import { ChevronRight, ExternalLink, Menu } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import AdminNavIcon from '@/components/admin/AdminNavIcon';
import {
  adminPrimaryLinks,
  adminSecondaryLinkGroups,
  getAdminBreadcrumbs,
  getAdminNavTitle,
  isAdminNavActive,
} from '@/components/admin/adminNav';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

interface AdminHeaderProps {
  userName: string;
}

export default function AdminHeader({ userName }: AdminHeaderProps) {
  const pathname = usePathname();
  const activeTitle = getAdminNavTitle(pathname);
  const breadcrumbs = getAdminBreadcrumbs(pathname);
  const mobileSubtitle = breadcrumbs.map((crumb) => crumb.label).join(' / ');
  const initial = userName.slice(0, 1).toUpperCase();
  const linkClass = (active: boolean) => cn(
    'flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
    active ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
  );

  return (
    <>
      <header className="sticky top-0 z-30 hidden min-h-14 items-center justify-between gap-4 border-b border-border bg-card/95 px-7 backdrop-blur lg:flex">
        {breadcrumbs.length > 1 ? (
          <nav aria-label="ตำแหน่งหน้าปัจจุบัน" className="min-w-0">
            <ol className="flex flex-wrap items-center gap-1.5 text-sm">
              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <li key={`${crumb.label}-${index}`} className="flex items-center gap-1.5">
                    {index > 0 ? <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" /> : null}
                    {crumb.href && !isLast ? (
                      <Link
                        href={crumb.href}
                        className="rounded-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span
                        aria-current={isLast ? 'page' : undefined}
                        className="font-heading text-base font-semibold text-foreground"
                      >
                        {crumb.label}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        ) : (
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-medium text-muted-foreground">ศูนย์จัดการ MilerDev</span>
            <span className="text-muted-foreground/60" aria-hidden="true">/</span>
            {/* Each page renders its own h1; the bar only names the section. */}
            <p className="font-heading text-base font-semibold text-foreground">{activeTitle}</p>
          </div>
        )}
      </header>

      <header className="sticky top-0 z-40 flex min-h-16 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur lg:hidden">
        <Link
          href="/admin"
          className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-[0.68rem] font-bold text-primary-foreground">MD</span>
          <div className="min-w-0">
            <strong className="block truncate text-sm font-semibold text-foreground">MilerDev</strong>
            <span className="block truncate text-xs text-muted-foreground">{mobileSubtitle}</span>
          </div>
        </Link>

        <div className="flex items-center gap-1.5">
          <Button asChild variant="ghost" size="icon">
            <Link href="/" aria-label="ไปหน้าเว็บไซต์"><ExternalLink aria-hidden="true" /></Link>
          </Button>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" aria-label="เปิดเมนูผู้ดูแลระบบ"><Menu aria-hidden="true" /></Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[min(88vw,22rem)] p-0">
              <SheetHeader className="border-b border-border p-5 pr-14 text-left">
                <SheetTitle>ศูนย์จัดการ MilerDev</SheetTitle>
                <SheetDescription>เลือกส่วนที่ต้องการจัดการ</SheetDescription>
              </SheetHeader>

              <nav aria-label="เมนูผู้ดูแลระบบบนมือถือ" className="flex flex-1 flex-col gap-5 overflow-y-auto p-4">
                <div className="flex flex-col gap-1">
                  {adminPrimaryLinks.map((link) => {
                    const active = isAdminNavActive(pathname, link);
                    return (
                      <SheetClose asChild key={link.href}>
                        <Link href={link.href} aria-current={active ? 'page' : undefined} className={linkClass(active)}>
                          <AdminNavIcon name={link.icon} />
                          <span>{link.label}</span>
                        </Link>
                      </SheetClose>
                    );
                  })}
                </div>

                {adminSecondaryLinkGroups.map((group) => (
                  <div key={group.title}>
                    <p className="mb-1.5 px-3 text-xs font-semibold text-muted-foreground">{group.title}</p>
                    <div className="flex flex-col gap-1">
                      {group.items.map((link) => {
                        const active = isAdminNavActive(pathname, link);
                        return (
                          <SheetClose asChild key={link.href}>
                            <Link href={link.href} aria-current={active ? 'page' : undefined} className={linkClass(active)}>
                              <AdminNavIcon name={link.icon} />
                              <span>{link.label}</span>
                            </Link>
                          </SheetClose>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </nav>

              <SheetFooter className="border-t border-border p-4">
                <SheetClose asChild>
                  <Link
                    href="/profile"
                    className="flex items-center gap-3 rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <span className="grid size-9 place-items-center rounded-full bg-muted text-xs font-semibold">{initial}</span>
                    <div className="min-w-0 text-left">
                      <strong className="block truncate text-sm font-medium">{userName}</strong>
                      <span className="block text-xs text-muted-foreground">ผู้ดูแลระบบ</span>
                    </div>
                  </Link>
                </SheetClose>
              </SheetFooter>
            </SheetContent>
          </Sheet>
        </div>
      </header>
    </>
  );
}

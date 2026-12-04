'use client';

import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import AdminNavIcon from '@/components/admin/AdminNavIcon';
import { adminPrimaryLinks, adminSecondaryLinkGroups, isAdminNavActive } from '@/components/admin/adminNav';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface AdminSidebarProps {
  userName: string;
}

export default function AdminSidebar({ userName }: AdminSidebarProps) {
  const pathname = usePathname();
  const initial = userName.slice(0, 1).toUpperCase();
  const linkClass = (active: boolean) => cn(
    'flex min-h-9 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
    active ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
  );

  return (
    <aside aria-label="แถบนำทางผู้ดูแลระบบ" className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-border bg-card lg:flex">
      <div className="border-b border-border p-4">
        <Link href="/admin" className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          <span className="grid size-10 place-items-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">MD</span>
          <div className="min-w-0">
            <strong className="block truncate text-sm font-semibold text-foreground">MilerDev</strong>
            <span className="block text-xs text-muted-foreground">ศูนย์จัดการระบบ</span>
          </div>
        </Link>
      </div>

      <nav aria-label="เมนูผู้ดูแลระบบ" className="flex flex-1 flex-col gap-5 overflow-y-auto p-3">
        <div className="flex flex-col gap-1">
          {adminPrimaryLinks.map((link) => {
            const active = isAdminNavActive(pathname, link);
            return (
              <Link key={link.href} href={link.href} aria-current={active ? 'page' : undefined} className={linkClass(active)}>
                <AdminNavIcon name={link.icon} />
                <span className="truncate">{link.label}</span>
              </Link>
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
                  <Link key={link.href} href={link.href} aria-current={active ? 'page' : undefined} className={linkClass(active)}>
                    <AdminNavIcon name={link.icon} />
                    <span className="truncate">{link.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="flex flex-col gap-3 border-t border-border p-4">
        <Button asChild variant="outline" size="sm" className="w-full justify-start">
          <Link href="/"><ExternalLink />ไปหน้าเว็บไซต์</Link>
        </Button>
        <Link href="/profile" className="flex items-center gap-3 rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-foreground">{initial}</span>
          <div className="min-w-0 flex-1">
            <strong className="block truncate text-sm font-medium text-foreground">{userName}</strong>
            <span className="block text-xs text-muted-foreground">ผู้ดูแลระบบ</span>
          </div>
        </Link>
      </div>
    </aside>
  );
}

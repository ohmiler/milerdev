import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { requireMember } from '@/lib/auth/member-access';
import { readNavbarSession } from '@/lib/navbar-session';
import { db } from '@/lib/db';
import { accounts, users, enrollments } from '@/lib/db/schema';
import LearnerAccountShell from '@/components/account/LearnerAccountShell';
import PasswordSettingsForm from '@/components/settings/PasswordSettingsForm';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import ProfileForm from './ProfileForm';
import { formatThaiMonthYear } from '@/lib/format';

export const metadata: Metadata = {
  title: 'บัญชีของฉัน',
  description: 'จัดการชื่อในบัญชีและการเข้าสู่ระบบของคุณ',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

async function getAccount(userId: string) {
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
      role: users.role,
      createdAt: users.createdAt,
      hasPassword: sql<number>`${users.passwordHash} is not null`,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) return null;

  const [[enrollmentStats], [google]] = await Promise.all([
    db.select({ count: count() }).from(enrollments).where(and(eq(enrollments.userId, userId), isNull(enrollments.revokedAt))),
    db.select({ count: count() }).from(accounts).where(and(eq(accounts.userId, userId), eq(accounts.provider, 'google'))),
  ]);

  return {
    ...user,
    hasPassword: Boolean(user.hasPassword),
    signsInWithGoogle: (google?.count ?? 0) > 0,
    totalEnrollments: enrollmentStats?.count || 0,
  };
}

function getRoleLabel(role: string) {
  if (role === 'admin') return 'ผู้ดูแลระบบ';
  if (role === 'instructor') return 'ผู้สอน';
  return 'สมาชิก';
}

export default async function ProfilePage() {
  const member = await requireMember('/profile');
  const [account, initialSession] = await Promise.all([getAccount(member.id), readNavbarSession()]);
  if (!account) notFound();

  const memberSince = formatThaiMonthYear(account.createdAt);

  return (
    <LearnerAccountShell
      current="profile"
      initialSession={initialSession}
      title="บัญชีของฉัน"
      description="ชื่อที่ใช้ในบัญชีและบนใบรับรอง และวิธีเข้าสู่ระบบของคุณ"
    >
      {/* One page for who you are and how you sign in; the old settings page redirects here. */}
      <div className="flex flex-col gap-6">
        <section aria-labelledby="profile-identity-title">
          <Card>
            <CardHeader>
              {/* CardHeader is a grid, so the photo and the name share a row of their own. */}
              <div className="flex items-center gap-4">
                <Avatar size="lg" variant="brand">
                  {account.avatarUrl && <AvatarImage src={account.avatarUrl} alt={account.name || 'รูปโปรไฟล์สมาชิก'} />}
                  <AvatarFallback aria-hidden>{account.name?.charAt(0).toUpperCase() || 'U'}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-col gap-1">
                  <CardTitle>
                    <h2 id="profile-identity-title">{account.name || 'ไม่ระบุชื่อ'}</h2>
                  </CardTitle>
                  <CardDescription className="break-all">{account.email}</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-3" aria-label="ข้อมูลสรุปบัญชี">
                <div><dt className="text-sm text-muted-foreground">คอร์สที่ลงทะเบียนเรียน</dt><dd className="mt-1 font-semibold tabular-nums">{account.totalEnrollments}</dd></div>
                <div><dt className="text-sm text-muted-foreground">ประเภทบัญชี</dt><dd className="mt-1 font-semibold">{getRoleLabel(account.role)}</dd></div>
                <div><dt className="text-sm text-muted-foreground">สมาชิกตั้งแต่</dt><dd className="mt-1 font-semibold tabular-nums">{memberSince}</dd></div>
              </dl>
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="edit-profile-title">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2 id="edit-profile-title">ชื่อในบัญชี</h2>
              </CardTitle>
              <CardDescription>ชื่อนี้แสดงในบัญชีสมาชิกและบนใบรับรองที่ออกใหม่</CardDescription>
            </CardHeader>
            <CardContent><ProfileForm user={{ name: account.name, email: account.email }} /></CardContent>
          </Card>
        </section>

        <section aria-labelledby="security-settings-title">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2 id="security-settings-title">การเข้าสู่ระบบ</h2>
              </CardTitle>
              <CardDescription>รหัสผ่านสำหรับเข้าสู่ระบบด้วยอีเมล</CardDescription>
            </CardHeader>
            <CardContent>
              <PasswordSettingsForm hasPassword={account.hasPassword} signsInWithGoogle={account.signsInWithGoogle} />
            </CardContent>
          </Card>
        </section>
      </div>
    </LearnerAccountShell>
  );
}

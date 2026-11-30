import { Suspense } from 'react';
import Link from 'next/link';
import AuthReturnCourse from '@/components/auth/AuthReturnCourse';
import AuthShell from '@/components/auth/AuthShell';
import LoginForm from '@/components/auth/LoginForm';
import { Skeleton } from '@/components/ui/skeleton';
import { createAuthReturnHref, resolveSafeAuthReturn } from '@/lib/auth/safe-auth-return';
import { getAuthReturnCourse } from '@/lib/courses/auth-return-course';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}) {
  const { callbackUrl } = await searchParams;
  const { pathname: returnTo } = resolveSafeAuthReturn(callbackUrl);
  const registerHref = createAuthReturnHref('/register', returnTo);
  const forgotPasswordHref = createAuthReturnHref('/forgot-password', returnTo);
  // A visitor who pressed "buy" on a course page lands here: show the course, and the way in for a new buyer.
  const returnCourse = await getAuthReturnCourse(returnTo);

  return (
    <AuthShell
      pageId={'login'}
      panelTitle={'เข้าสู่ระบบ'}
      panelDescription={returnCourse ? 'เข้าสู่ระบบเพื่อไปต่อกับคอร์สที่คุณเลือก' : 'ใช้บัญชี MilerDev เพื่อกลับไปเรียนต่อ'}
    >
      {returnCourse ? (
        <AuthReturnCourse course={returnCourse}>
          ยังไม่มีบัญชี? <Link href={registerHref}>สมัครสมาชิกฟรี</Link> แล้วกลับมาที่คอร์สนี้ได้ทันที
        </AuthReturnCourse>
      ) : null}
      <Suspense fallback={<div className="flex flex-col gap-4" aria-busy="true"><span className="sr-only" role="status" aria-live="polite">กำลังเตรียมแบบฟอร์ม</span><Skeleton aria-hidden="true" className="h-5 w-24" /><Skeleton aria-hidden="true" className="h-11 w-full" /><Skeleton aria-hidden="true" className="h-11 w-full" /></div>}>
        <LoginForm
          returnTo={returnTo}
          registerHref={registerHref}
          forgotPasswordHref={forgotPasswordHref}
        />
      </Suspense>
    </AuthShell>
  );
}

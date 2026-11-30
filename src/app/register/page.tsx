import AuthReturnCourse from '@/components/auth/AuthReturnCourse';
import AuthShell from '@/components/auth/AuthShell';
import RegisterForm from '@/components/auth/RegisterForm';
import { createAuthReturnHref, resolveSafeAuthReturn } from '@/lib/auth/safe-auth-return';
import { getAuthReturnCourse } from '@/lib/courses/auth-return-course';

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}) {
  const { callbackUrl } = await searchParams;
  const { pathname: returnTo } = resolveSafeAuthReturn(callbackUrl);
  const loginHref = createAuthReturnHref('/login', returnTo);
  const forgotPasswordHref = createAuthReturnHref('/forgot-password', returnTo);
  // A visitor who came from a course page sees that course above the form.
  const returnCourse = await getAuthReturnCourse(returnTo);

  return (
    <AuthShell
      pageId={'register'}
      variant={'register'}
      panelTitle={'สมัครสมาชิก'}
      panelDescription={'ยืนยันอีเมลก่อนตั้งรหัสผ่าน หรือสมัครด้วย Google'}
    >
      {returnCourse ? (
        <AuthReturnCourse course={returnCourse}>
          สมัครเสร็จแล้วระบบจะพากลับมาที่คอร์สนี้
        </AuthReturnCourse>
      ) : null}
      <RegisterForm
        returnTo={returnTo}
        loginHref={loginHref}
        forgotPasswordHref={forgotPasswordHref}
      />
    </AuthShell>
  );
}

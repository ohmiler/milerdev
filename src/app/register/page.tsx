import AuthShell from '@/components/auth/AuthShell';
import RegisterForm from '@/components/auth/RegisterForm';
import { createAuthReturnHref, resolveSafeAuthReturn } from '@/lib/auth/safe-auth-return';
import { getPurchaseContext } from '@/lib/courses/purchase-context';
import { getPublicTurnstileSiteKey } from '@/lib/security/turnstile';

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}) {
  const { callbackUrl } = await searchParams;
  const { pathname: returnTo } = resolveSafeAuthReturn(callbackUrl);
  const loginHref = createAuthReturnHref('/login', returnTo);
  const forgotPasswordHref = createAuthReturnHref('/forgot-password', returnTo);
  // A guest sent here by a buy button sees what they are buying.
  const purchase = await getPurchaseContext(returnTo);

  return (
    <AuthShell
      pageId={'register'}
      variant={'register'}
      panelTitle={purchase ? `สร้างบัญชีเพื่อซื้อ${purchase.kind === 'bundle' ? 'ชุดคอร์สนี้' : 'คอร์สนี้'}` : 'สมัครสมาชิก'}
      panelDescription={purchase ? 'สมัครสมาชิกฟรี แล้วเลือกวิธีชำระเงินต่อได้ทันที' : 'ยืนยันอีเมลก่อนตั้งรหัสผ่าน หรือสมัครสมาชิกด้วย Google'}
      purchase={purchase}
    >
      <RegisterForm
        returnTo={returnTo}
        loginHref={loginHref}
        forgotPasswordHref={forgotPasswordHref}
        turnstileSiteKey={getPublicTurnstileSiteKey()}
      />
    </AuthShell>
  );
}

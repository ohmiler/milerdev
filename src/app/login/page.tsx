import AuthShell from '@/components/auth/AuthShell';
import LoginForm from '@/components/auth/LoginForm';
import { createAuthReturnHref, resolveSafeAuthReturn } from '@/lib/auth/safe-auth-return';
import { getPurchaseContext } from '@/lib/courses/purchase-context';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}) {
  const { callbackUrl } = await searchParams;
  const { pathname: returnTo } = resolveSafeAuthReturn(callbackUrl);
  const registerHref = createAuthReturnHref('/register', returnTo);
  const forgotPasswordHref = createAuthReturnHref('/forgot-password', returnTo);
  // A guest sent here by a buy button sees what they are buying.
  const purchase = await getPurchaseContext(returnTo);

  return (
    <AuthShell
      pageId={'login'}
      panelTitle={purchase ? `เข้าสู่ระบบเพื่อซื้อ${purchase.kind === 'bundle' ? 'ชุดคอร์สนี้' : 'คอร์สนี้'}` : 'เข้าสู่ระบบ'}
      panelDescription={purchase ? 'เข้าสู่ระบบแล้วเลือกวิธีชำระเงินต่อได้ทันที' : 'ใช้บัญชี MilerDev เพื่อกลับไปเรียนต่อ'}
      purchase={purchase}
    >
      <LoginForm
        returnTo={returnTo}
        registerHref={registerHref}
        forgotPasswordHref={forgotPasswordHref}
      />
    </AuthShell>
  );
}

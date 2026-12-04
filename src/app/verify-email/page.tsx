import type { Metadata } from 'next';
import AuthShell from '@/components/auth/AuthShell';
import VerifyEmailForm from '@/components/auth/VerifyEmailForm';
import { createAuthReturnHref, resolveSafeAuthReturn } from '@/lib/auth/safe-auth-return';
import { getPurchaseContext } from '@/lib/courses/purchase-context';

export const metadata: Metadata = {
  title: 'ยืนยันอีเมล',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function VerifyEmailPage({ searchParams }: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}) {
  const { callbackUrl } = await searchParams;
  const { pathname: returnTo } = resolveSafeAuthReturn(callbackUrl);
  const purchase = await getPurchaseContext(returnTo);

  return (
    <AuthShell
      pageId="verify-email"
      variant="register"
      panelTitle={purchase ? `ยืนยันอีเมลเพื่อซื้อ${purchase.kind === 'bundle' ? 'ชุดคอร์สนี้' : 'คอร์สนี้'}` : 'ยืนยันอีเมลและสร้างบัญชี'}
      panelDescription={purchase ? 'ตั้งชื่อและรหัสผ่านให้เสร็จ แล้วเลือกวิธีชำระเงินต่อได้ทันที' : 'ตั้งชื่อและรหัสผ่านเพื่อสมัครสมาชิกให้เสร็จ'}
      purchase={purchase}
    >
      <VerifyEmailForm
        registerHref={createAuthReturnHref('/register', returnTo)}
        loginHref={createAuthReturnHref('/login', returnTo)}
      />
    </AuthShell>
  );
}

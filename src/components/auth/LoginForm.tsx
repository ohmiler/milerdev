'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { signIn } from '@/lib/auth-client';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import type { SafeAuthReturnPath } from '@/lib/auth/safe-auth-return';
import { GoogleIcon } from './AuthIcons';
import { AuthDivider, AuthError, AuthField, AuthFootnote, AuthNotice, PasswordInput } from './AuthFormLayout';

const ACCOUNT_NOT_LINKED_MESSAGE =
  'ยังไม่สามารถเชื่อม Google กับบัญชีเดิมได้ หากมีบัญชีด้วยอีเมลนี้ ให้ตั้งรหัสผ่านใหม่ผ่านอีเมล แล้วเข้าสู่ระบบด้วยรหัสผ่านใหม่';

export const AUTH_ERROR_MESSAGES: Record<string, string> = {
  OAuthAccountNotLinked: ACCOUNT_NOT_LINKED_MESSAGE,
  account_not_linked: ACCOUNT_NOT_LINKED_MESSAGE,
  unable_to_link_account: ACCOUNT_NOT_LINKED_MESSAGE,
  access_denied: 'ยกเลิกการเข้าสู่ระบบด้วย Google แล้ว คุณสามารถลองใหม่หรือเข้าสู่ระบบด้วยอีเมลได้',
  AccessDenied: 'ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่อีกครั้ง',
  state_mismatch: 'เซสชันการเข้าสู่ระบบหมดอายุ กรุณากดเข้าสู่ระบบด้วย Google อีกครั้ง',
  please_restart_the_process: 'เซสชันการเข้าสู่ระบบหมดอายุ กรุณากดเข้าสู่ระบบด้วย Google อีกครั้ง',
  email_not_verified: 'บัญชี Google นี้ยังไม่ได้ยืนยันอีเมล กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ',
  Configuration: 'ระบบเข้าสู่ระบบ Google ยังตั้งค่าไม่สมบูรณ์ กรุณาลองใหม่อีกครั้งภายหลัง',
  Verification: 'ลิงก์เข้าสู่ระบบไม่ถูกต้องหรือหมดอายุแล้ว',
  unauthorized: 'กรุณาเข้าสู่ระบบก่อนเข้าใช้งานหน้านี้',
};

/** Only the server's refusal (401) says the email or password is wrong; anything else is not the learner's fault. */
function describeCredentialsError(status: number | undefined): string {
  if (status === undefined || status === 401) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
  if (status === 429) return 'ส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่';
  return 'ระบบขัดข้องชั่วคราว ยังตรวจสอบบัญชีไม่ได้ กรุณาลองใหม่อีกครั้ง';
}

function isAccountNotLinkedError(code: string | null): boolean {
  return (
    code === 'OAuthAccountNotLinked'
    || code === 'account_not_linked'
    || code === 'unable_to_link_account'
  );
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginForm({
  returnTo,
  registerHref,
  forgotPasswordHref,
}: {
  returnTo: SafeAuthReturnPath;
  registerHref: string;
  forgotPasswordHref: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const arrivalReason = searchParams.get('reason');
  const arrivalMessage = arrivalReason === 'password-reset'
    ? 'ตั้งรหัสผ่านใหม่แล้ว กรุณาเข้าสู่ระบบอีกครั้ง'
    : arrivalReason === 'password-changed'
      ? 'เปลี่ยนรหัสผ่านแล้ว กรุณาเข้าสู่ระบบอีกครั้ง'
      : '';

  // An ?error= code from the sign-in redirect shows until the next attempt replaces it.
  const errorCode = searchParams.get('error');
  const [shownErrorCode, setShownErrorCode] = useState<string | null>(null);
  if (errorCode !== shownErrorCode) {
    setShownErrorCode(errorCode);
    if (errorCode) setError(AUTH_ERROR_MESSAGES[errorCode] || 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ กรุณาลองใหม่อีกครั้ง');
  }

  const handleGoogleSignIn = async () => {
    if (loading || googleLoading) return;
    setError('');
    setGoogleLoading(true);
    try {
      const result = (await signIn('google', { callbackUrl: returnTo })) as { error?: string } | undefined;
      if (result?.error) {
        setError(AUTH_ERROR_MESSAGES[result.error] || 'ไม่สามารถเข้าสู่ระบบด้วย Google ได้ กรุณาลองใหม่อีกครั้ง');
        setGoogleLoading(false);
      }
    } catch {
      setError('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError('');

    const normalizedEmail = email.trim();
    const nextEmailError = !normalizedEmail
      ? 'กรุณากรอกอีเมล'
      : !EMAIL_PATTERN.test(normalizedEmail)
        ? 'กรุณากรอกอีเมลให้ถูกต้อง'
        : '';
    const nextPasswordError = !password ? 'กรุณากรอกรหัสผ่าน' : '';

    if (nextEmailError || nextPasswordError) {
      setEmailError(nextEmailError);
      setPasswordError(nextPasswordError);
      (nextEmailError ? emailRef : passwordRef).current?.focus();
      return;
    }

    setEmail(normalizedEmail);
    setEmailError('');
    setPasswordError('');
    setLoading(true);

    try {
      const result = await signIn('credentials', {
        email: normalizedEmail,
        password,
        redirect: false,
      });

      if (result?.error) {
        setError(describeCredentialsError(result.status));
      } else {
        router.push(returnTo);
        router.refresh();
      }
    } catch {
      setError('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {arrivalMessage && <AuthNotice>{arrivalMessage}</AuthNotice>}
      {error && (
        <AuthError>
          {error}
          {isAccountNotLinkedError(errorCode) && (
            <div className="mt-3 space-y-2">
              <Link href={forgotPasswordHref} className="font-semibold text-link underline underline-offset-4">
                ตั้งรหัสผ่านใหม่ผ่านอีเมล
              </Link>
              <p>หากกำลังใช้บัญชีอื่นอยู่ ให้ออกจากระบบก่อนลองเข้า Google อีกครั้ง</p>
            </div>
          )}
        </AuthError>
      )}

      {/* Google first: one tap for a new or returning buyer, with no email link to wait for. */}
      <Button
        type="button"
        onClick={() => void handleGoogleSignIn()}
        variant="outline"
        className="w-full"
        disabled={loading || googleLoading}
        aria-busy={googleLoading}
      >
        {googleLoading ? <Spinner data-icon="inline-start" aria-hidden="true" /> : <GoogleIcon />}
        {googleLoading ? 'กำลังเชื่อมต่อ Google...' : 'เข้าสู่ระบบด้วย Google'}
      </Button>

      <AuthDivider>หรือใช้อีเมล</AuthDivider>

      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5" aria-busy={loading}>
        <FieldGroup className="gap-5">
          <AuthField
            htmlFor="login-email"
            label="อีเมล"
            invalid={Boolean(emailError)}
            error={emailError ? { id: 'login-email-error', message: emailError } : undefined}
          >
            <Input
              ref={emailRef}
              id={'login-email'}
              name={'email'}
              type={'email'}
              inputMode="email"
              spellCheck={false}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (emailError) setEmailError('');
              }}
              required
              autoComplete={'email'}
              placeholder={'name@example.com'}
              aria-invalid={Boolean(emailError) || undefined}
              aria-describedby={emailError ? 'login-email-error' : undefined}
            />
          </AuthField>

          <AuthField
            htmlFor="login-password"
            label="รหัสผ่าน"
            invalid={Boolean(passwordError)}
            error={passwordError ? { id: 'login-password-error', message: passwordError } : undefined}
            trailing={(
              <Link className="inline-flex min-h-7 items-center text-caption font-semibold text-link underline underline-offset-4" href={forgotPasswordHref}>
                ลืมรหัสผ่าน?
              </Link>
            )}
          >
            <PasswordInput
              ref={passwordRef}
              id={'login-password'}
              name={'password'}
              visible={showPassword}
              onVisibilityChange={() => setShowPassword((visible) => !visible)}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (passwordError) setPasswordError('');
              }}
              required
              autoComplete={'current-password'}
              placeholder={'••••••••'}
              aria-invalid={Boolean(passwordError) || undefined}
              aria-describedby={passwordError ? 'login-password-error' : undefined}
            />
          </AuthField>
        </FieldGroup>

        <Button type="submit" className="w-full" disabled={loading} aria-busy={loading}>
          {loading && <Spinner data-icon="inline-start" aria-hidden="true" />}
          {loading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
        </Button>
      </form>

      <AuthFootnote>
        ยังไม่มีบัญชี?{' '}
        <Link href={registerHref} className="text-link! underline underline-offset-4">
          สมัครสมาชิกฟรี
        </Link>
      </AuthFootnote>
      <p className="mt-2 text-center text-caption leading-5 text-muted-foreground">
        การเข้าสู่ระบบจะใช้ข้อมูลบัญชีตาม{' '}
        <Link href="/privacy" className="font-semibold text-link underline underline-offset-4">
          นโยบายความเป็นส่วนตัว
        </Link>{' '}
        ของ MilerDev
      </p>
    </>
  );
}

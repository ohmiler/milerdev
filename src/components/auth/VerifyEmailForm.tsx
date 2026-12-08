'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from '@/lib/auth-client';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { getPasswordPolicyError } from '@/lib/auth/password-policy';
import { AuthError, AuthField, PasswordInput, RecoveryState } from './AuthFormLayout';
import PasswordPolicyFeedback from './PasswordPolicyFeedback';

// A path on this site, as the server validated it; anything else falls back to the sign-in link.
const isSitePath = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\');

export default function VerifyEmailForm({ registerHref, loginHref }: { registerHref: string; loginHref: string }) {
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmationRef = useRef<HTMLInputElement>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmationError, setConfirmationError] = useState('');
  const [completedHref, setCompletedHref] = useState('');
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const value = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
    // Keep the bearer link out of later history entries and request URLs.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setToken(/^[a-f0-9]{64}$/.test(value) ? value : '');
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading || !token) return;
    setError('');

    const nextNameError = name.trim().length < 2 ? 'กรุณากรอกชื่ออย่างน้อย 2 ตัวอักษร' : '';
    const nextPasswordError = getPasswordPolicyError(password);
    const nextConfirmationError = !confirmation
      ? 'กรุณายืนยันรหัสผ่าน'
      : password !== confirmation
        ? 'รหัสผ่านไม่ตรงกัน'
        : '';

    if (nextNameError || nextPasswordError || nextConfirmationError) {
      setNameError(nextNameError);
      setPasswordError(nextPasswordError);
      setConfirmationError(nextConfirmationError);
      if (nextNameError) nameRef.current?.focus();
      else if (nextPasswordError) passwordRef.current?.focus();
      else confirmationRef.current?.focus();
      return;
    }

    setNameError('');
    setPasswordError('');
    setConfirmationError('');
    setLoading(true);
    try {
      const response = await fetch('/api/auth/register/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, name: name.trim(), password }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(response.status === 429 ? 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' : 'ไม่สามารถยืนยันได้ ลิงก์อาจหมดอายุ ถูกใช้แล้ว หรือมีบัญชีอยู่แล้ว กรุณาลองใหม่หรือเข้าสู่ระบบ');
        return;
      }
      const chosenPassword = password;
      setToken(''); setPassword(''); setConfirmation('');
      const fallbackHref = typeof data.loginHref === 'string' && data.loginHref.startsWith('/login?callbackUrl=') ? data.loginHref : loginHref;
      // The account exists now. Sign the new member in with the password they just chose, through the
      // normal credentials sign-in, and continue where they were going (a product page opens checkout).
      // If that sign-in fails, the account is still made and the sign-in link remains.
      if (typeof data.email === 'string' && isSitePath(data.returnTo)) {
        setSigningIn(true);
        const result = await signIn('credentials', { email: data.email, password: chosenPassword, redirect: false }).catch(() => null);
        if (result && !result.error) {
          router.push(data.returnTo);
          router.refresh();
          return;
        }
        setSigningIn(false);
      }
      setCompletedHref(fallbackHref);
    } catch { setError('เกิดข้อผิดพลาด กรุณาลองใหม่'); }
    finally { setLoading(false); }
  }

  if (signingIn) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="flex items-center gap-3 rounded-xl border border-border/80 bg-muted p-4 text-sm font-medium text-foreground"
      >
        <Spinner className="size-5 shrink-0 text-link" aria-hidden="true" />
        <span>สร้างบัญชีแล้ว กำลังเข้าสู่ระบบ...</span>
      </div>
    );
  }
  if (completedHref) return <RecoveryState tone="success" title="ยืนยันอีเมลและสร้างบัญชีแล้ว" actions={<Button asChild><Link href={completedHref}>เข้าสู่ระบบ</Link></Button>}><p>ใช้รหัสผ่านที่คุณเพิ่งตั้งเพื่อเข้าสู่ระบบ</p></RecoveryState>;
  if (token === null) {
    return (
      <div role="status" aria-live="polite" aria-busy="true" className="flex flex-col gap-5">
        <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <Spinner className="size-4 shrink-0" aria-hidden="true" />
          <span>กำลังเตรียมแบบฟอร์ม...</span>
        </div>
        <div aria-hidden="true" className="flex flex-col gap-4">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
    );
  }
  if (!token) return <RecoveryState tone="error" title="กรุณาเปิดลิงก์จากอีเมล" actions={<Button asChild><Link href={registerHref}>ขอลิงก์ยืนยันใหม่</Link></Button>}><p>หากรีเฟรชหน้านี้ ให้เปิดลิงก์จากอีเมลอีกครั้ง</p></RecoveryState>;
  return <>
    {error && <AuthError>{error}</AuthError>}
    <form noValidate onSubmit={submit} className="flex flex-col gap-5" aria-busy={loading}>
      <FieldGroup className="gap-5">
        <AuthField
          htmlFor="verify-name"
          label="ชื่อ-นามสกุล"
          invalid={Boolean(nameError)}
          error={nameError ? { id: 'verify-name-error', message: nameError } : undefined}
        >
          <Input
            ref={nameRef}
            id="verify-name"
            name="name"
            autoComplete="name"
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (nameError) setNameError('');
            }}
            aria-invalid={Boolean(nameError) || undefined}
            aria-describedby={nameError ? 'verify-name-error' : undefined}
          />
        </AuthField>

        <AuthField
          htmlFor="verify-password"
          label="รหัสผ่าน"
          invalid={Boolean(passwordError)}
          error={passwordError ? { id: 'verify-password-error', message: passwordError } : undefined}
        >
          <PasswordInput
            ref={passwordRef}
            id="verify-password"
            name="password"
            autoComplete="new-password"
            required
            visible={visible}
            onVisibilityChange={() => setVisible((value) => !value)}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (passwordError) setPasswordError('');
            }}
            aria-invalid={Boolean(passwordError) || undefined}
            aria-describedby={passwordError ? 'verify-password-policy verify-password-error' : 'verify-password-policy'}
          />
        </AuthField>

        <PasswordPolicyFeedback password={password} id="verify-password-policy" />

        <AuthField
          htmlFor="verify-confirm"
          label="ยืนยันรหัสผ่าน"
          invalid={Boolean(confirmationError)}
          error={confirmationError ? { id: 'verify-confirm-error', message: confirmationError } : undefined}
        >
          <PasswordInput
            ref={confirmationRef}
            id="verify-confirm"
            name="confirmPassword"
            autoComplete="new-password"
            required
            visible={confirmVisible}
            onVisibilityChange={() => setConfirmVisible((value) => !value)}
            value={confirmation}
            onChange={(event) => {
              setConfirmation(event.target.value);
              if (confirmationError) setConfirmationError('');
            }}
            aria-invalid={Boolean(confirmationError) || undefined}
            aria-describedby={confirmationError ? 'verify-confirm-error' : undefined}
            showLabel="แสดงรหัสผ่านยืนยัน"
            hideLabel="ซ่อนรหัสผ่านยืนยัน"
          />
        </AuthField>
      </FieldGroup>

      <p className="text-sm leading-6 text-muted-foreground">
        การสร้างบัญชีหมายถึงคุณยอมรับ{' '}
        <Link href="/terms" className="font-semibold text-link underline underline-offset-4">ข้อกำหนดการใช้งาน</Link>
        {' '}และ{' '}
        <Link href="/privacy" className="font-semibold text-link underline underline-offset-4">นโยบายความเป็นส่วนตัว</Link>
      </p>

      <Button type="submit" className="w-full" disabled={loading} aria-busy={loading}>
        {loading && <Spinner data-icon="inline-start" aria-hidden="true" />}
        {loading ? 'กำลังสร้างบัญชี...' : 'สร้างบัญชีและเข้าสู่ระบบ'}
      </Button>
    </form>
    <div className="mt-5 flex flex-wrap justify-center gap-4 text-sm">
      <Link href={registerHref} className="font-semibold text-link underline underline-offset-4">ขอลิงก์ยืนยันใหม่</Link>
      <Link href={loginHref} className="font-semibold text-link underline underline-offset-4">เข้าสู่ระบบ</Link>
    </div>
  </>;
}

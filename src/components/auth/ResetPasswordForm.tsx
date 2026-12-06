'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { getAuthPublicError } from '@/lib/auth/public-error';
import { getPasswordPolicyError } from '@/lib/auth/password-policy';
import { AuthError, AuthField, AuthFootnote, PasswordInput, RecoveryState } from './AuthFormLayout';
import PasswordPolicyFeedback from './PasswordPolicyFeedback';

const isSafeSitePath = (value: string | null): value is string =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\');

export default function ResetPasswordForm({
  forgotPasswordHref,
  loginHref,
  successLoginHref,
}: {
  forgotPasswordHref: string;
  loginHref: string;
  successLoginHref: string;
}) {
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [invalidLink, setInvalidLink] = useState(false);
  const [error, setError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const searchParams = new URLSearchParams(window.location.search);
    // Prefer fragment tokens; fall back to query tokens for already-sent emails during rollout.
    const value = hashParams.get('token') || searchParams.get('token') || '';
    const nextSearch = new URLSearchParams();
    const callbackUrl = searchParams.get('callbackUrl');
    if (isSafeSitePath(callbackUrl)) {
      nextSearch.set('callbackUrl', callbackUrl);
    }
    const cleanQuery = nextSearch.toString();
    // Keep the bearer link out of later history entries and request URLs.
    window.history.replaceState(null, '', `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`);
    setToken(/^[a-f0-9]{64}$/.test(value) ? value : '');
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading || !token) return;
    setError('');

    const nextPasswordError = getPasswordPolicyError(password);
    if (nextPasswordError) {
      setPasswordError(nextPasswordError);
      setConfirmPasswordError('');
      passwordRef.current?.focus();
      return;
    }

    if (password !== confirmPassword) {
      setPasswordError('');
      setConfirmPasswordError('รหัสผ่านไม่ตรงกัน');
      confirmPasswordRef.current?.focus();
      return;
    }

    setPasswordError('');
    setConfirmPasswordError('');

    setLoading(true);
    try {
      const response = await fetch('/api/auth/reset-password/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        setToken('');
        setPassword('');
        setConfirmPassword('');
        setSuccess(true);
      } else if (data.kind === 'invalid_or_expired_link') {
        setToken('');
        setInvalidLink(true);
      } else {
        setError(getAuthPublicError(response.status, data));
      }
    } catch {
      setError('เกิดข้อผิดพลาด กรุณาลองใหม่');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <RecoveryState tone={'success'} title={'ตั้งรหัสผ่านใหม่แล้ว'} actions={<Button asChild><Link href={successLoginHref}>ไปหน้าเข้าสู่ระบบ</Link></Button>}><p>เพื่อความปลอดภัย กรุณาเข้าสู่ระบบอีกครั้ง</p></RecoveryState>
    );
  }

  if (invalidLink) {
    return (
      <RecoveryState tone={'error'} title={'ลิงก์นี้ใช้ไม่ได้แล้ว'} actions={<><Button asChild><Link href={forgotPasswordHref}>ขอลิงก์ใหม่</Link></Button><Button variant={'outline'} asChild><Link href={loginHref}>กลับไปหน้าเข้าสู่ระบบ</Link></Button></>}><p>ลิงก์อาจหมดอายุหรือถูกใช้ไปแล้ว กรุณาขอลิงก์ใหม่</p></RecoveryState>
    );
  }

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
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <RecoveryState tone={'error'} title={'ลิงก์ไม่สมบูรณ์'} actions={<><Button asChild><Link href={forgotPasswordHref}>ขอลิงก์ใหม่</Link></Button><Button variant={'outline'} asChild><Link href={loginHref}>กลับไปหน้าเข้าสู่ระบบ</Link></Button></>}><p>กรุณาขอลิงก์ตั้งรหัสผ่านใหม่</p></RecoveryState>
    );
  }

  return (
    <>
      {error && <AuthError live={'polite'}>{error}</AuthError>}
      <form onSubmit={handleSubmit} className="flex flex-col gap-5" aria-busy={loading} noValidate>
        <FieldGroup className="gap-5">
          <AuthField
            htmlFor="reset-password"
            label="รหัสผ่านใหม่"
            invalid={Boolean(passwordError)}
            error={passwordError ? { id: 'reset-password-error', message: passwordError } : undefined}
          >
            <PasswordInput
              ref={passwordRef}
              id={'reset-password'}
              name={'password'}
              visible={showPassword}
              onVisibilityChange={() => setShowPassword((visible) => !visible)}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (passwordError) setPasswordError('');
              }}
              required
              minLength={15}
              autoComplete={'new-password'}
              placeholder={'••••••••'}
              aria-invalid={Boolean(passwordError) || undefined}
              aria-describedby={passwordError ? 'reset-password-policy reset-password-error' : 'reset-password-policy'}
            />
          </AuthField>

          <AuthField
            htmlFor="reset-confirm-password"
            label="ยืนยันรหัสผ่านใหม่"
            invalid={Boolean(confirmPasswordError)}
            error={confirmPasswordError ? { id: 'reset-confirm-password-error', message: confirmPasswordError } : undefined}
          >
            <PasswordInput
              ref={confirmPasswordRef}
              id={'reset-confirm-password'}
              name={'confirmPassword'}
              visible={showConfirmPassword}
              onVisibilityChange={() => setShowConfirmPassword((visible) => !visible)}
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                if (confirmPasswordError) setConfirmPasswordError('');
              }}
              required
              minLength={15}
              autoComplete={'new-password'}
              placeholder={'••••••••'}
              aria-invalid={Boolean(confirmPasswordError) || undefined}
              aria-describedby={confirmPasswordError ? 'reset-confirm-password-error' : undefined}
              showLabel="แสดงรหัสผ่านยืนยัน"
              hideLabel="ซ่อนรหัสผ่านยืนยัน"
            />
          </AuthField>
        </FieldGroup>

        <PasswordPolicyFeedback password={password} id={'reset-password-policy'} />

        <Button type="submit" className="w-full" disabled={loading} aria-busy={loading}>
          {loading && <Spinner data-icon="inline-start" aria-hidden="true" />}
          {loading ? 'กำลังบันทึก...' : 'ตั้งรหัสผ่านใหม่'}
        </Button>
      </form>
      <AuthFootnote>
        <Link href={loginHref} className="text-link! underline underline-offset-4">
          กลับไปหน้าเข้าสู่ระบบ
        </Link>
      </AuthFootnote>
    </>
  );
}

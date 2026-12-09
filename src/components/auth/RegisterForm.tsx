'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { signIn } from '@/lib/auth-client';
import { MailCheck } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { getAuthPublicError } from '@/lib/auth/public-error';
import type { SafeAuthReturnPath } from '@/lib/auth/safe-auth-return';
import { GoogleIcon } from './AuthIcons';
import { AuthDivider, AuthError, AuthField, AuthFootnote } from './AuthFormLayout';
import TurnstileWidget from '@/components/security/TurnstileWidget';

const SENT_STEPS = [
  'เปิดอีเมลจาก MilerDev ถ้าไม่เจอ ดูในสแปมหรือโปรโมชัน',
  'กดลิงก์ในอีเมลภายใน 30 นาที',
  'ตั้งชื่อและรหัสผ่านเพื่อสมัครให้เสร็จ',
] as const;

export default function RegisterForm({ returnTo, loginHref, forgotPasswordHref, turnstileSiteKey = null }: {
  returnTo: SafeAuthReturnPath; loginHref: string; forgotPasswordHref: string; turnstileSiteKey?: string | null;
}) {
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const turnstileRequired = Boolean(turnstileSiteKey);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function handleGoogleSignIn() {
    if (loading || googleLoading) return;
    setError('');
    setGoogleLoading(true);
    try {
      const result = (await signIn('google', { callbackUrl: returnTo })) as { error?: string } | undefined;
      if (result?.error) {
        setError('ไม่สามารถสมัครสมาชิกด้วย Google ได้ กรุณาลองใหม่อีกครั้ง');
        setGoogleLoading(false);
      }
    } catch {
      setError('เกิดข้อผิดพลาด กรุณาลองใหม่');
      setGoogleLoading(false);
    }
  }

  async function requestVerification() {
    if (loading || cooldown > 0) return;
    setError('');
    const normalizedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setEmailError('กรุณากรอกอีเมลให้ถูกต้อง');
      emailRef.current?.focus();
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      setError('กรุณายืนยันความปลอดภัยก่อนส่งคำขอ');
      return;
    }
    setEmail(normalizedEmail);
    setEmailError('');
    setLoading(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normalizedEmail,
          callbackUrl: returnTo,
          ...(turnstileRequired ? { turnstileToken } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) { setError(getAuthPublicError(response.status, data)); return; }
      setSent(true);
      setCooldown(60);
    } catch { setError('เกิดข้อผิดพลาด กรุณาลองใหม่'); }
    finally {
      setLoading(false);
      if (turnstileRequired) {
        setTurnstileResetSignal((count) => count + 1);
      }
    }
  }

  // Neutral on purpose: it never says whether the address has an account, and it does not repeat the address.
  if (sent) return <div className="flex flex-col gap-5">
    <Alert variant="success" role="status" aria-live="polite">
      <MailCheck aria-hidden="true" />
      <AlertTitle>ตรวจอีเมลของคุณ</AlertTitle>
      <AlertDescription>ถ้าอีเมลนี้ยังไม่มีบัญชี เราจะส่งลิงก์ยืนยันไปให้</AlertDescription>
    </Alert>
    <ol className="flex flex-col gap-3">
      {SENT_STEPS.map((step, index) => (
        <li key={step} className="flex items-start gap-3">
          <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-navy font-heading text-sm font-semibold text-white">{index + 1}</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
    {error && <AuthError live="polite">{error}</AuthError>}
    {turnstileRequired && (
      <TurnstileWidget
        siteKey={turnstileSiteKey}
        action="register"
        onTokenChange={setTurnstileToken}
        resetSignal={turnstileResetSignal}
      />
    )}
    <div className="flex flex-wrap gap-3">
      <Button type="button" variant="outline" className="flex-1 basis-56" onClick={() => void requestVerification()} disabled={loading || cooldown > 0 || (turnstileRequired && !turnstileToken)} aria-busy={loading}>
        {loading && <Spinner data-icon="inline-start" aria-hidden="true" />}
        {loading ? 'กำลังส่งคำขอ...' : cooldown > 0 ? `ส่งอีกครั้งได้ใน ${cooldown} วินาที` : 'ส่งอีเมลอีกครั้ง'}
      </Button>
      <Button type="button" variant="outline" className="flex-1 basis-40" onClick={() => { setSent(false); setEmail(''); setError(''); setEmailError(''); setCooldown(0); }}>ใช้อีเมลอื่น</Button>
    </div>
    <div className="text-sm text-muted-foreground">
      <p>
        มีบัญชีอยู่แล้ว?{' '}
        <Link href={loginHref} className="font-semibold text-link underline underline-offset-4">เข้าสู่ระบบ</Link>
        {' · '}ลืมรหัสผ่าน?{' '}
        <Link href={forgotPasswordHref} className="font-semibold text-link underline underline-offset-4">ตั้งรหัสผ่านใหม่</Link>
      </p>
      <p className="mt-1 text-caption">ส่งอีเมลยืนยันได้ไม่เกิน 3 ครั้งต่อชั่วโมง</p>
    </div>
  </div>;

  return <>
    {error && <AuthError live="polite">{error}</AuthError>}
    {/* Google first: the account is ready at once, with no email link to wait for. */}
    <Button
      type="button"
      variant="outline"
      className="w-full"
      disabled={loading || googleLoading}
      aria-busy={googleLoading}
      onClick={() => void handleGoogleSignIn()}
    >
      {googleLoading ? <Spinner data-icon="inline-start" aria-hidden="true" /> : <GoogleIcon />}
      {googleLoading ? 'กำลังเชื่อมต่อ Google...' : 'สมัครสมาชิกด้วย Google'}
    </Button>
    <AuthDivider>หรือสมัครด้วยอีเมล</AuthDivider>
    <form noValidate aria-busy={loading} className="flex flex-col gap-5" onSubmit={(event) => { event.preventDefault(); void requestVerification(); }}>
      <AuthField htmlFor="register-email" label="อีเมล" invalid={!!emailError} error={emailError ? { id: 'register-email-error', message: emailError } : undefined}>
        <Input
          ref={emailRef}
          id="register-email"
          name="email"
          type="email"
          inputMode="email"
          spellCheck={false}
          placeholder="name@example.com"
          required
          maxLength={255}
          autoComplete="email"
          value={email}
          onChange={(event) => { setEmail(event.target.value); setEmailError(''); }}
          aria-invalid={!!emailError || undefined}
          aria-describedby={emailError ? 'register-email-error' : undefined}
        />
      </AuthField>
      {turnstileRequired && (
        <TurnstileWidget
          siteKey={turnstileSiteKey}
          action="register"
          onTokenChange={setTurnstileToken}
          resetSignal={turnstileResetSignal}
        />
      )}
      <Button type="submit" className="w-full" disabled={loading || (turnstileRequired && !turnstileToken)} aria-busy={loading}>
        {loading && <Spinner data-icon="inline-start" aria-hidden="true" />}
        {loading ? 'กำลังส่งคำขอ...' : 'ส่งลิงก์ยืนยันอีเมล'}
      </Button>
    </form>
    <AuthFootnote>
      มีบัญชีอยู่แล้ว?{' '}
      <Link href={loginHref} className="text-link! underline underline-offset-4">เข้าสู่ระบบ</Link>
    </AuthFootnote>
    <p className="mt-2 text-center text-caption leading-5 text-muted-foreground">
      อ่าน{' '}
      <Link href="/terms" className="font-semibold text-link underline underline-offset-4">ข้อกำหนดการใช้งาน</Link>
      {' '}และ{' '}
      <Link href="/privacy" className="font-semibold text-link underline underline-offset-4">นโยบายความเป็นส่วนตัว</Link>
      {' '}ก่อนสมัครสมาชิก
    </p>
  </>;
}

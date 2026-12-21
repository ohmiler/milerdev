'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getPasswordPolicyError } from '@/lib/auth/password-policy';
import PasswordPolicyFeedback from '@/components/auth/PasswordPolicyFeedback';
import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { signOut } from '@/lib/auth-client';

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { PasswordInput } from '@/components/auth/AuthFormLayout';

export default function PasswordSettingsForm({
  hasPassword,
  signsInWithGoogle = false,
}: {
  hasPassword: boolean;
  // A Google sign-in is linked. Without one, a passwordless account sets its first password by email.
  signsInWithGoogle?: boolean;
}) {
  const router = useRouter();
  const busy = useRef(false);
  const currentPasswordRef = useRef<HTMLInputElement>(null);
  const newPasswordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const [openItem, setOpenItem] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [currentPasswordError, setCurrentPasswordError] = useState('');
  const [newPasswordError, setNewPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const [success, setSuccess] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const policyError = getPasswordPolicyError(newPassword);
  const passwordsMatch = newPassword === confirmPassword;
  const visibleConfirmError = confirmPasswordError || (confirmPassword && !passwordsMatch ? 'รหัสผ่านใหม่ไม่ตรงกัน' : '');

  function resetForm() {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    setCurrentPasswordError('');
    setNewPasswordError('');
    setConfirmPasswordError('');
    setSuccess(false);
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy.current || success) return;
    setError('');

    const nextCurrentError = !currentPassword ? 'กรุณากรอกรหัสผ่านปัจจุบัน' : '';
    const nextNewError = !newPassword ? 'กรุณากรอกรหัสผ่านใหม่' : policyError;
    const nextConfirmError = !confirmPassword
      ? 'กรุณายืนยันรหัสผ่านใหม่'
      : !passwordsMatch
        ? 'รหัสผ่านใหม่ไม่ตรงกัน'
        : '';

    if (nextCurrentError || nextNewError || nextConfirmError) {
      setCurrentPasswordError(nextCurrentError);
      setNewPasswordError(nextNewError);
      setConfirmPasswordError(nextConfirmError);
      if (nextCurrentError) currentPasswordRef.current?.focus();
      else if (nextNewError) newPasswordRef.current?.focus();
      else confirmPasswordRef.current?.focus();
      return;
    }

    setCurrentPasswordError('');
    setNewPasswordError('');
    setConfirmPasswordError('');

    busy.current = true;
    setLoading(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await response.json();

      if (response.ok) {
        resetForm();
        setSuccess(true);
        try {
          await signOut({ redirect: false });
          router.replace('/login?reason=password-changed');
          router.refresh();
        } catch {
          // The password mutation succeeded; retain the fresh sign-in action.
        }
      } else {
        setError(data.error || 'เกิดข้อผิดพลาด กรุณาลองใหม่');
      }
    } catch {
      setError('ไม่สามารถเชื่อมต่อได้ กรุณาลองใหม่');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  if (!hasPassword && signsInWithGoogle) {
    return (
      <Alert>
        <Info aria-hidden="true" />
        <AlertTitle>รหัสผ่าน</AlertTitle>
        <AlertDescription>
          บัญชีนี้เข้าสู่ระบบด้วย Google จึงไม่ต้องตั้งรหัสผ่านแยก
          <div className="mt-3"><Badge variant="secondary">เข้าสู่ระบบด้วย Google</Badge></div>
        </AlertDescription>
      </Alert>
    );
  }

  if (!hasPassword) {
    return (
      <Alert>
        <Info aria-hidden="true" />
        <AlertTitle>บัญชีนี้ยังไม่มีรหัสผ่าน</AlertTitle>
        <AlertDescription>
          ตั้งรหัสผ่านแรกได้ด้วยลิงก์ทางอีเมล จากหน้าลืมรหัสผ่าน
          <div className="mt-3">
            <Button asChild variant="outline" size="sm"><Link href="/forgot-password">ตั้งรหัสผ่านผ่านอีเมล</Link></Button>
          </div>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Accordion
      type="single"
      collapsible
      value={openItem}
      onValueChange={(value) => {
        if (busy.current || success) return;
        setOpenItem(value);
        if (!value) resetForm();
      }}
    >
      <AccordionItem value="change-password">
        <AccordionTrigger disabled={loading || success}>
          <span className="flex flex-col items-start gap-1 text-left">
            <strong>เปลี่ยนรหัสผ่าน</strong>
            <span>ยืนยันรหัสผ่านปัจจุบันก่อนตั้งรหัสผ่านใหม่</span>
          </span>
        </AccordionTrigger>
        <AccordionContent>
          {success ? (
            <Alert variant="success" role="status">
              <CircleCheck aria-hidden="true" />
              <AlertTitle>เปลี่ยนรหัสผ่านสำเร็จ</AlertTitle>
              <AlertDescription>เซสชันเดิมถูกยกเลิก กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่
                <Button asChild className="mt-3"><Link href="/login?reason=password-changed">เข้าสู่ระบบใหม่</Link></Button>
              </AlertDescription>
            </Alert>
          ) : (
            <form noValidate className="flex flex-col gap-5" onSubmit={handleSubmit} aria-busy={loading}>
              {error && (
                <Alert variant="destructive" role="alert">
                  <CircleAlert aria-hidden="true" />
                  <AlertTitle>เปลี่ยนรหัสผ่านไม่สำเร็จ</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <FieldGroup className="gap-5">
                <Field data-invalid={Boolean(currentPasswordError) || undefined}>
                  <FieldLabel htmlFor="current-password">รหัสผ่านปัจจุบัน</FieldLabel>
                  <PasswordInput
                    ref={currentPasswordRef}
                    id="current-password"
                    name="currentPassword"
                    visible={showCurrentPassword}
                    onVisibilityChange={() => setShowCurrentPassword((show) => !show)}
                    value={currentPassword}
                    onChange={(event) => {
                      setCurrentPassword(event.target.value);
                      if (currentPasswordError) setCurrentPasswordError('');
                    }}
                    disabled={loading}
                    required
                    autoComplete="current-password"
                    aria-invalid={Boolean(currentPasswordError) || undefined}
                    aria-describedby={currentPasswordError ? 'current-password-error' : undefined}
                    showLabel="แสดงรหัสผ่านปัจจุบัน"
                    hideLabel="ซ่อนรหัสผ่านปัจจุบัน"
                  />
                  {currentPasswordError && (
                    <FieldError id="current-password-error">{currentPasswordError}</FieldError>
                  )}
                </Field>

                <Field data-invalid={Boolean(newPasswordError) || undefined}>
                  <FieldLabel htmlFor="new-password">รหัสผ่านใหม่</FieldLabel>
                  <PasswordInput
                    ref={newPasswordRef}
                    id="new-password"
                    name="newPassword"
                    visible={showNewPassword}
                    onVisibilityChange={() => setShowNewPassword((show) => !show)}
                    value={newPassword}
                    onChange={(event) => {
                      setNewPassword(event.target.value);
                      if (newPasswordError) setNewPasswordError('');
                    }}
                    disabled={loading}
                    required
                    autoComplete="new-password"
                    aria-invalid={Boolean(newPasswordError) || undefined}
                    aria-describedby={newPasswordError ? 'password-strength new-password-error' : 'password-strength'}
                    showLabel="แสดงรหัสผ่านใหม่"
                    hideLabel="ซ่อนรหัสผ่านใหม่"
                  />
                  {newPasswordError && (
                    <FieldError id="new-password-error">{newPasswordError}</FieldError>
                  )}
                  <PasswordPolicyFeedback id="password-strength" password={newPassword} />
                </Field>

                <Field data-invalid={Boolean(visibleConfirmError) || undefined}>
                  <FieldLabel htmlFor="confirm-password">ยืนยันรหัสผ่านใหม่</FieldLabel>
                  <PasswordInput
                    ref={confirmPasswordRef}
                    id="confirm-password"
                    name="confirmPassword"
                    visible={showConfirmPassword}
                    onVisibilityChange={() => setShowConfirmPassword((show) => !show)}
                    value={confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value);
                      if (confirmPasswordError) setConfirmPasswordError('');
                    }}
                    disabled={loading}
                    required
                    autoComplete="new-password"
                    aria-invalid={Boolean(visibleConfirmError) || undefined}
                    aria-describedby={visibleConfirmError ? 'password-match-error' : undefined}
                    showLabel="แสดงรหัสผ่านยืนยัน"
                    hideLabel="ซ่อนรหัสผ่านยืนยัน"
                  />
                  {visibleConfirmError && (
                    <FieldError id="password-match-error">{visibleConfirmError}</FieldError>
                  )}
                </Field>
              </FieldGroup>

              <Alert>
                <Info aria-hidden="true" />
                <AlertTitle>หลังเปลี่ยนรหัสผ่าน ระบบจะออกจากระบบทุกอุปกรณ์</AlertTitle>
                <AlertDescription>
                  เซสชันที่เข้าสู่ระบบอยู่ทั้งหมดจะถูกยกเลิกทันที และคุณจะต้องเข้าสู่ระบบใหม่ด้วยรหัสผ่านใหม่
                </AlertDescription>
              </Alert>

              <div className="flex flex-wrap justify-end gap-3">
                <Button
                  disabled={loading}
                  variant="outline"
                  type="button"
                  onClick={() => {
                    setOpenItem('');
                    resetForm();
                  }}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={loading} aria-busy={loading}>
                  {loading && <Spinner data-icon="inline-start" aria-hidden="true" />}
                  {loading ? 'กำลังบันทึก...' : 'เปลี่ยนรหัสผ่าน'}
                </Button>
              </div>
            </form>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

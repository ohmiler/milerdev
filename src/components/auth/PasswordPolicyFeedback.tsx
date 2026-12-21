import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  getPasswordPolicy,
} from '@/lib/auth/password-policy';
import { Check, CircleAlert, X } from 'lucide-react';

function Requirement({
  passed,
  tone = 'default',
  children,
}: {
  passed: boolean;
  tone?: 'default' | 'destructive';
  children: string;
}) {
  return (
    <li
      className={
        tone === 'destructive'
          ? 'flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-muted px-3 py-2 text-sm leading-6 text-destructive'
          : 'flex items-start gap-2 text-sm leading-6'
      }
    >
      {passed ? (
        <Check className="mt-1 size-4 shrink-0 text-success" aria-hidden="true" />
      ) : (
        <X
          className={
            tone === 'destructive'
              ? 'mt-1 size-4 shrink-0 text-destructive'
              : 'mt-1 size-4 shrink-0 text-muted-foreground'
          }
          aria-hidden="true"
        />
      )}
      <span className="min-w-0 flex-1 break-words">
        <span
          className={
            passed
              ? 'font-medium text-foreground'
              : tone === 'destructive'
                ? 'font-medium text-destructive'
                : 'text-foreground'
          }
        >
          {children}
        </span>
        <span
          className={
            passed
              ? 'ml-1.5 text-caption font-medium text-success'
              : tone === 'destructive'
                ? 'ml-1.5 text-caption font-medium text-destructive'
                : 'ml-1.5 text-caption text-muted-foreground'
          }
        >
          — {passed ? 'ผ่าน' : 'ยังไม่ผ่าน'}
        </span>
      </span>
    </li>
  );
}

export default function PasswordPolicyFeedback({
  password,
  id,
}: {
  password: string;
  id: string;
}) {
  const policy = getPasswordPolicy(password);
  const length = [...password.normalize('NFC')].length;
  const isTooLong = length > PASSWORD_MAX_LENGTH;
  const progressPercent = Math.min(100, Math.round((length / PASSWORD_MIN_LENGTH) * 100));

  return (
    <Card id={id}>
      <CardHeader>
        <CardTitle>ข้อกำหนดรหัสผ่านใหม่</CardTitle>
        <CardDescription>
          ใช้วลียาวที่เดายาก เว้นวรรคและภาษาไทยได้ ระบบจะตรวจรหัสผ่านที่พบในข้อมูลรั่วไหลเมื่อส่งคำขอ
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-caption">
            <span className="text-muted-foreground">ความยาวรหัสผ่าน</span>
            <span
              aria-live="polite"
              aria-atomic="true"
              className={
                isTooLong
                  ? 'font-mono font-semibold text-destructive'
                  : policy.checks.length
                    ? 'font-mono font-semibold text-success'
                    : 'font-mono text-muted-foreground'
              }
            >
              {length}/{PASSWORD_MIN_LENGTH} ตัวอักษร
              {isTooLong ? ` (สูงสุด ${PASSWORD_MAX_LENGTH})` : ''}
            </span>
          </div>
          <div
            aria-hidden="true"
            className="h-1.5 w-full overflow-hidden rounded-full bg-border"
          >
            <div
              className={
                isTooLong
                  ? 'h-full rounded-full bg-destructive transition-[width] duration-150'
                  : policy.checks.length
                    ? 'h-full rounded-full bg-success transition-[width] duration-150'
                    : 'h-full rounded-full bg-primary transition-[width] duration-150'
              }
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        <ul className="flex flex-col gap-2">
          <Requirement passed={policy.checks.length} tone={isTooLong ? 'destructive' : 'default'}>
            ยาว 15–128 ตัวอักษร
          </Requirement>
          <Requirement
            passed={policy.checks.characters}
            tone={!policy.checks.characters ? 'destructive' : 'default'}
          >
            ไม่มีอักขระควบคุมหรืออักขระที่ไม่สมบูรณ์
          </Requirement>
        </ul>

        {!policy.checks.characters ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-muted px-3 py-2 text-sm leading-6 text-destructive"
          >
            <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">
              พบอักขระควบคุมหรืออักขระที่ไม่สมบูรณ์ กรุณาลบออกก่อนบันทึก
            </span>
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

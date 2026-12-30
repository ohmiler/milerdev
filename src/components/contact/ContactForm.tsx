'use client';

import Link from 'next/link';
import { useSession } from '@/lib/auth-client';
import { useEffect, useRef, useState } from 'react';
import { FeedbackState, PendingButton } from '@/components/status/FeedbackState';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { CONTACT_EMAIL, CONTACT_TOPICS, type ContactTopic } from '@/lib/content/contact';
import TurnstileWidget from '@/components/security/TurnstileWidget';

type SubmitStatus = 'idle' | 'success' | 'error';

type FieldErrors = Partial<Record<'name' | 'email' | 'subject' | 'message', string>>;

const emptyForm = { name: '', email: '', subject: '', message: '' };

function validateContactForm(form: typeof emptyForm): FieldErrors {
  const errors: FieldErrors = {};
  if (form.name.trim().length < 2) errors.name = 'กรุณากรอกชื่ออย่างน้อย 2 ตัวอักษร';
  const email = form.email.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'กรุณากรอกอีเมลให้ถูกต้อง';
  if (!CONTACT_TOPICS.includes(form.subject as (typeof CONTACT_TOPICS)[number])) {
    errors.subject = 'กรุณาเลือกเรื่องที่ต้องการติดต่อ';
  }
  if (form.message.trim().length < 10) errors.message = 'กรุณากรอกรายละเอียดอย่างน้อย 10 ตัวอักษร';
  return errors;
}

// Takes the focus only so that the answer is scrolled into view and read out, below the sticky header.
const resultClass = 'scroll-mt-28 rounded-xl outline-none';

const PAYMENT_REF_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

export default function ContactForm({
  turnstileSiteKey = null,
  initialSubject,
  initialReference,
}: {
  turnstileSiteKey?: string | null;
  initialSubject?: ContactTopic;
  initialReference?: string;
}) {
  const [formData, setFormData] = useState(() => {
    const subject = initialSubject && CONTACT_TOPICS.includes(initialSubject) ? initialSubject : '';
    const ref = initialReference && PAYMENT_REF_PATTERN.test(initialReference) ? initialReference : '';
    return {
      ...emptyForm,
      subject,
      message: ref ? `เลขอ้างอิงการชำระเงิน: ${ref}\n` : '',
    };
  });
  const [honey, setHoney] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const firstSubjectRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitBusyRef = useRef(false);
  const [submitStatus, setSubmitStatus] = useState<SubmitStatus>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [offerEmail, setOfferEmail] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const turnstileRequired = Boolean(turnstileSiteKey);
  // When the form appeared, for the server's too-fast-to-be-human check. Set after mount: reading the clock is not pure.
  const formLoadTime = useRef(0);
  useEffect(() => {
    formLoadTime.current = Date.now();
  }, []);
  // The button is at the end of a long form and the answer at its start, out of sight on a phone.
  useEffect(() => {
    if (submitStatus !== 'idle') resultRef.current?.focus();
  }, [submitStatus]);
  const { data: session } = useSession();
  const member = session?.user;
  const [prefilledFor, setPrefilledFor] = useState<string | null>(null);

  // A signed-in member's name and email are filled in once, without overwriting anything already typed.
  if (member?.email && prefilledFor !== member.email) {
    setPrefilledFor(member.email);
    setFormData((current) => ({
      ...current,
      name: current.name || member.name || '',
      email: current.email || member.email || '',
    }));
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitBusyRef.current) return;

    const validationErrors = validateContactForm(formData);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setSubmitStatus('idle');
      setErrorMessage('');
      if (validationErrors.name) nameRef.current?.focus();
      else if (validationErrors.email) emailRef.current?.focus();
      else if (validationErrors.subject) firstSubjectRef.current?.focus();
      else if (validationErrors.message) messageRef.current?.focus();
      return;
    }

    if (turnstileRequired && !turnstileToken) {
      setErrorMessage('กรุณายืนยันความปลอดภัยก่อนส่งข้อความ');
      setSubmitStatus('error');
      return;
    }

    submitBusyRef.current = true;
    setIsSubmitting(true);
    setSubmitStatus('idle');
    setErrorMessage('');
    setOfferEmail(false);
    setFieldErrors({});

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          _honey: honey,
          _timestamp: formLoadTime.current,
          ...(turnstileRequired ? { turnstileToken } : {}),
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(data.error || 'ส่งข้อความไม่สำเร็จ กรุณาตรวจข้อมูลแล้วลองอีกครั้ง');
        // Our side failed, so trying again may not help.
        setOfferEmail(response.status >= 500);
        setSubmitStatus('error');
      } else {
        setSubmitStatus('success');
        // The same person may write again: keep who they are, clear what they wrote.
        setFormData({ ...emptyForm, name: formData.name, email: formData.email });
        formLoadTime.current = Date.now();
      }
    } catch {
      setErrorMessage('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง');
      setSubmitStatus('error');
    } finally {
      submitBusyRef.current = false;
      setIsSubmitting(false);
      if (turnstileRequired) {
        setTurnstileResetSignal((count) => count + 1);
      }
    }
  };

  if (submitStatus === 'success') {
    return (
      <div ref={resultRef} tabIndex={-1} className={resultClass}>
        <FeedbackState
          state={'success'}
          title={'ส่งข้อความเรียบร้อย'}
          description={'ทีมได้รับรายละเอียดแล้ว และจะตอบกลับผ่านอีเมลที่คุณระบุ'}
          action={(
            <div className={'flex flex-wrap gap-2'}>
              <Button type={'button'} onClick={() => setSubmitStatus('idle')}>ส่งข้อความใหม่</Button>
              <Button asChild variant={'outline'}>
                <Link href={'/faq'}>กลับไปดูคำถามที่พบบ่อย</Link>
              </Button>
            </div>
          )}
        />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className={'flex flex-col gap-5'} aria-busy={isSubmitting}>
      <span className={'sr-only'} role={'status'} aria-live={'polite'}>
        {isSubmitting ? 'กำลังส่งข้อความ กรุณารอสักครู่' : ''}
      </span>

      <div className={'sr-only'} inert={true} aria-hidden={true}>
        <Field>
          <FieldLabel htmlFor={'contact-website'}>เว็บไซต์</FieldLabel>
          <Input id={'contact-website'} type={'text'} name={'website'} tabIndex={-1} autoComplete={'off'} value={honey} onChange={(event) => setHoney(event.target.value)} />
        </Field>
      </div>

      {submitStatus === 'error' && errorMessage ? (
        <div ref={resultRef} tabIndex={-1} className={resultClass}>
          <FeedbackState
            state={'error'}
            title={'ส่งข้อความไม่สำเร็จ'}
            description={errorMessage}
            action={offerEmail ? (
              <Button asChild variant={'outline'} className={'h-auto min-h-11 text-center whitespace-normal'}>
                <a href={`mailto:${CONTACT_EMAIL}`}>ส่งอีเมลไปที่ {CONTACT_EMAIL}</a>
              </Button>
            ) : undefined}
          />
        </div>
      ) : null}

      <FieldGroup className={'gap-5'}>
        <div className={'grid gap-5 sm:grid-cols-2'}>
          <Field data-invalid={Boolean(fieldErrors.name) || undefined}>
            <FieldLabel htmlFor={'contact-name'}>ชื่อ</FieldLabel>
            <Input ref={nameRef} id={'contact-name'} name={'name'} type={'text'} required minLength={2} maxLength={100} autoComplete={'name'} aria-invalid={Boolean(fieldErrors.name) || undefined} aria-describedby={fieldErrors.name ? 'contact-name-error' : undefined} value={formData.name} onChange={(event) => { setFormData({ ...formData, name: event.target.value }); setFieldErrors((prev) => ({ ...prev, name: undefined })); }} placeholder={'ชื่อที่ใช้ติดต่อ'} />
            {fieldErrors.name ? <FieldError id={'contact-name-error'}>{fieldErrors.name}</FieldError> : null}
          </Field>
          <Field data-invalid={Boolean(fieldErrors.email) || undefined}>
            <FieldLabel htmlFor={'contact-email'}>อีเมล</FieldLabel>
            <Input ref={emailRef} id={'contact-email'} name={'email'} type={'email'} required maxLength={255} autoComplete={'email'} aria-invalid={Boolean(fieldErrors.email) || undefined} aria-describedby={fieldErrors.email ? 'contact-email-error' : undefined} value={formData.email} onChange={(event) => { setFormData({ ...formData, email: event.target.value }); setFieldErrors((prev) => ({ ...prev, email: undefined })); }} placeholder={'name@example.com'} />
            {fieldErrors.email ? <FieldError id={'contact-email-error'}>{fieldErrors.email}</FieldError> : null}
          </Field>
        </div>

        <FieldSet className={'gap-0'} aria-describedby={fieldErrors.subject ? 'contact-subject-error' : undefined}>
          <FieldLegend variant={'label'}>เรื่องที่ต้องการติดต่อ</FieldLegend>
          <div className={'grid gap-2 sm:grid-cols-2'}>
            {CONTACT_TOPICS.map((topic, index) => (
              <label
                key={topic}
                className={'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border bg-background px-4 py-2.5 text-sm font-medium transition-colors hover:border-link/40 hover:bg-muted has-checked:border-link has-checked:bg-secondary/60 has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-1'}
              >
                <input
                  ref={index === 0 ? firstSubjectRef : undefined}
                  type={'radio'}
                  name={'subject'}
                  value={topic}
                  required
                  checked={formData.subject === topic}
                  onChange={() => { setFormData({ ...formData, subject: topic }); setFieldErrors((prev) => ({ ...prev, subject: undefined })); }}
                  className={'size-4 shrink-0 accent-primary'}
                />
                {topic}
              </label>
            ))}
          </div>
          {fieldErrors.subject ? <FieldError id={'contact-subject-error'} className={'mt-2'}>{fieldErrors.subject}</FieldError> : null}
          {formData.subject === 'การชำระเงิน' ? (
            <p className={'mt-3 text-sm leading-6 text-muted-foreground'}>
              {member ? (
                <>
                  สถานะของแต่ละรายการดูได้ที่{' '}
                  <Link className={'font-medium text-link hover:underline'} href={'/dashboard/payments'}>ประวัติการชำระเงิน</Link>
                  {' '}ถ้ายังไม่ตรง บอกชื่อคอร์สและวันที่ชำระมาด้วย
                </>
              ) : 'บอกชื่อคอร์สและวันที่ชำระมาด้วย เพื่อให้ตรวจสอบได้เร็วขึ้น'}
            </p>
          ) : null}
        </FieldSet>

        <Field data-invalid={Boolean(fieldErrors.message) || undefined}>
          <FieldLabel htmlFor={'contact-message'}>รายละเอียด</FieldLabel>
          <Textarea ref={messageRef} id={'contact-message'} name={'message'} required minLength={10} maxLength={5000} rows={7} aria-invalid={Boolean(fieldErrors.message) || undefined} aria-describedby={fieldErrors.message ? 'contact-message-error' : 'contact-message-hint'} value={formData.message} onChange={(event) => { setFormData({ ...formData, message: event.target.value }); setFieldErrors((prev) => ({ ...prev, message: undefined })); }} placeholder={'อธิบายสิ่งที่ต้องการให้ทีมช่วย พร้อมข้อมูลที่เกี่ยวข้อง'} />
          {fieldErrors.message ? <FieldError id={'contact-message-error'}>{fieldErrors.message}</FieldError> : <FieldDescription id={'contact-message-hint'}>10 ถึง 5,000 ตัวอักษร</FieldDescription>}
        </Field>
      </FieldGroup>

      {turnstileRequired && (
        <TurnstileWidget
          siteKey={turnstileSiteKey}
          action="contact"
          onTokenChange={setTurnstileToken}
          resetSignal={turnstileResetSignal}
        />
      )}

      <div className={'flex flex-col gap-4 border-t pt-5 sm:flex-row sm:items-center sm:justify-between'}>
        <p className={'max-w-md text-caption leading-5 text-muted-foreground'}>เมื่อส่งข้อความ คุณยืนยันว่าข้อมูลที่ระบุสามารถใช้เพื่อติดต่อกลับได้</p>
        <PendingButton
          className={'sm:min-w-44'}
          type={'submit'}
          pending={isSubmitting}
          disabled={turnstileRequired && !turnstileToken}
          pendingLabel={'กำลังส่งข้อความ…'}
        >
          {submitStatus === 'error' ? 'ลองส่งข้อความอีกครั้ง' : 'ส่งข้อความถึงทีม'}
        </PendingButton>
      </div>
    </form>
  );
}

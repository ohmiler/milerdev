import MainContent from '@/components/layout/MainContent';
import Link from 'next/link';
import ContactForm from '@/components/contact/ContactForm';
import { FacebookIcon } from '@/components/content/SocialIcons';
import Footer from '@/components/layout/Footer';
import Navbar from '@/components/layout/Navbar';
import PublicPageHeader from '@/components/layout/PublicPageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CONTACT_EMAIL, CONTACT_RESPONSE_TIME, CONTACT_TOPICS, FACEBOOK_PAGE_URL, type ContactTopic } from '@/lib/content/contact';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import { readNavbarSession } from '@/lib/navbar-session';
import { getPublicTurnstileSiteKey } from '@/lib/security/turnstile';

// The running promotion is read on each request so deploys never cache a build-time fallback.
export const dynamic = 'force-dynamic';

const PAYMENT_REF_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

function readSingleParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

function resolveContactTopic(raw: string): ContactTopic | undefined {
  return CONTACT_TOPICS.find((topic) => topic === raw);
}

function resolvePaymentReference(raw: string): string | undefined {
  return PAYMENT_REF_PATTERN.test(raw) ? raw : undefined;
}

export default async function ContactPage({
  searchParams,
}: {
  searchParams?: Promise<{ subject?: string | string[]; ref?: string | string[] }>;
} = {}) {
  const [promotion, initialSession, resolvedSearchParams] = await Promise.all([
    getSitePromotion(),
    readNavbarSession(),
    searchParams ?? Promise.resolve<{ subject?: string | string[]; ref?: string | string[] }>({}),
  ]);
  const initialSubject = resolveContactTopic(readSingleParam(resolvedSearchParams.subject));
  const initialReference = resolvePaymentReference(readSingleParam(resolvedSearchParams.ref));
  return (
    <>
      <Navbar promotion={promotion} initialSession={initialSession} />
      <MainContent className="bg-background">
        <PublicPageHeader
          variant="task"
          title="ติดต่อทีม MilerDev"
          description={`ถามเรื่องคอร์ส การชำระเงิน หรือเสนองานร่วมกันได้ ทีมตอบกลับ${CONTACT_RESPONSE_TIME}`}
        />

        {/* The form comes first, so on a phone it starts on the first screen; the other channels follow. */}
        <section className="py-8 sm:py-14" aria-labelledby="contact-form-title">
          <div className="container grid gap-6 lg:grid-cols-[1.3fr_.7fr] lg:gap-8">
            <Card className="shadow-[var(--academy-shadow-card)]">
              <CardHeader><CardTitle className="text-2xl sm:text-3xl"><h2 id="contact-form-title">ส่งข้อความถึงทีม</h2></CardTitle><p className="text-sm leading-6 text-muted-foreground">ทีมจะใช้ข้อมูลนี้เพื่อตอบกลับคำถามของคุณเท่านั้น</p></CardHeader>
              <CardContent className={'flex flex-col gap-5'}>
                <Button asChild variant={'link'} className={'h-auto min-h-8 w-fit justify-start px-0 py-1'}>
                  <Link href={'/faq'}>ลองดูคำถามที่พบบ่อยก่อน</Link>
                </Button>
                <ContactForm
                  turnstileSiteKey={getPublicTurnstileSiteKey()}
                  initialSubject={initialSubject}
                  initialReference={initialReference}
                />
              </CardContent>
            </Card>

            <aside aria-labelledby="contact-other-channels-title">
              <Card className="h-fit border-0 bg-navy text-navy-foreground shadow-[var(--academy-shadow-card)] [background-image:radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-accent)_16%,transparent),transparent_58%)]">
                <CardHeader><CardTitle className="text-2xl text-navy-foreground"><h2 id="contact-other-channels-title">ช่องทางอื่น</h2></CardTitle></CardHeader>
                <CardContent><dl className="divide-y divide-navy-border border-y border-navy-border">{[
                  ['อีเมล', <a key="email" className="rounded-sm text-link-inverse hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-navy" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>],
                  ['เพจ Facebook', <a key="facebook" className="inline-flex items-center gap-2 rounded-sm text-link-inverse hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-navy" href={FACEBOOK_PAGE_URL} target="_blank" rel="noopener noreferrer"><FacebookIcon />ทักแชทเพจ MilerDev{' '}<span className="sr-only">(เปิดในแท็บใหม่)</span></a>],
                  ['เวลาทำการ', <span key="hours" className="tabular-nums">จันทร์ถึงศุกร์<br />09:00 ถึง 18:00 น.</span>],
                  ['ตอบกลับ', CONTACT_RESPONSE_TIME],
                ].map(([label, value]) => <div key={String(label)} className="grid gap-2 py-5 sm:grid-cols-[7rem_1fr]"><dt className="text-sm font-semibold text-navy-foreground">{label}</dt><dd className="text-sm leading-6 text-navy-muted-foreground">{value}</dd></div>)}</dl><p className="mt-6 rounded-xl border border-navy-border bg-navy-raised p-4 text-caption leading-6 text-navy-muted-foreground">หลีกเลี่ยงการส่งรหัสผ่าน ข้อมูลบัตร หรือข้อมูลส่วนตัวที่ไม่จำเป็นผ่านแบบฟอร์มนี้</p></CardContent>
              </Card>
            </aside>
          </div>
        </section>
      </MainContent>
      <Footer />
    </>
  );
}

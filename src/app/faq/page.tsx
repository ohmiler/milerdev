import MainContent from '@/components/layout/MainContent';
import Link from 'next/link';
import FAQAccordion from '@/components/faq/FAQAccordion';
import FAQSearch from '@/components/faq/FAQSearch';
import Footer from '@/components/layout/Footer';
import Navbar from '@/components/layout/Navbar';
import SectionHeader from '@/components/layout/SectionHeader';
import { FAQ_CATEGORIES } from './faq-data';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { buildFaqPageJsonLd, serializeJsonLd } from '@/lib/content/seo';
import { getSitePromotion } from '@/lib/courses/site-promotion';
import { readNavbarSession } from '@/lib/navbar-session';

const faqJsonLd = buildFaqPageJsonLd(FAQ_CATEGORIES.flatMap((category) => category.items));

// The running promotion is read on each request so deploys never cache a build-time fallback.
export const dynamic = 'force-dynamic';

export default async function FAQPage() {
  const [promotion, initialSession] = await Promise.all([getSitePromotion(), readNavbarSession()]);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />
      <Navbar promotion={promotion} initialSession={initialSession} />
      <MainContent className="bg-background">
        {/* Short, so a phone shows the search and the first question on its first screen. */}
        <header className="border-b border-border/80 bg-background py-8 [background-image:radial-gradient(ellipse_at_18%_0%,color-mix(in_srgb,var(--color-accent-soft)_75%,transparent),transparent_55%)] sm:py-14">
          <div className="container">
            <h1 className="text-h1 font-semibold">คำตอบที่ช่วยให้ไปต่อได้</h1>
            <p className="mt-4 max-w-2xl text-base leading-8 text-muted-foreground sm:text-lg">เรื่องการเริ่มเรียน คอร์ส การชำระเงิน และบัญชี ถ้ายังไม่เจอคำตอบ <Link className="font-medium text-link hover:underline" href="/contact">ถามทีมได้เลย</Link></p>
          </div>
        </header>

        <section className="py-8 sm:py-14" aria-label="คำถามที่พบบ่อย">
          <FAQSearch
            categories={FAQ_CATEGORIES}
            nav={(
              <nav className="flex flex-col gap-1" aria-label="หมวดคำถาม">
                {FAQ_CATEGORIES.map((category, index) => (
                  <a className="block rounded-xl px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" href={`#faq-category-${index + 1}`} key={category.title}>
                    {category.title}
                  </a>
                ))}
              </nav>
            )}
            footer={(
              <section aria-labelledby="faq-contact-title">
                <Card className="border-0 bg-navy py-0 text-navy-foreground shadow-[var(--academy-shadow-card)] [background-image:radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-accent)_16%,transparent),transparent_58%)]"><CardContent className="p-6 sm:p-8"><h2 id="faq-contact-title" className="text-h3 font-semibold text-navy-foreground">ยังไม่เจอคำตอบที่ตรงกับเรื่องของคุณ</h2><p className="mt-3 max-w-2xl text-sm leading-7 text-navy-muted-foreground">ส่งรายละเอียดให้ทีม MilerDev พร้อมข้อมูลที่จำเป็น เราจะตอบกลับผ่านอีเมลที่คุณระบุ</p><Button className="mt-6" asChild><Link href="/contact">ติดต่อทีม MilerDev →</Link></Button></CardContent></Card>
              </section>
            )}
          >
            {FAQ_CATEGORIES.map((category, index) => (
              <section id={`faq-category-${index + 1}`} className="scroll-mt-24" aria-labelledby={`faq-category-title-${index + 1}`} key={category.title}>
                <SectionHeader
                  id={`faq-category-title-${index + 1}`}
                  eyebrow={`${category.items.length} คำถาม`}
                  title={category.title}
                  className="mb-5"
                />
                <FAQAccordion categoryIndex={index} items={category.items} />
              </section>
            ))}
          </FAQSearch>
        </section>
      </MainContent>
      <Footer />
    </>
  );
}

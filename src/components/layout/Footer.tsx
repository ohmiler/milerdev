import Image from 'next/image';
import Link from 'next/link';
import { DiscordIcon, FacebookIcon, YouTubeIcon } from '@/components/content/SocialIcons';
import { CONTACT_EMAIL, FACEBOOK_PAGE_URL } from '@/lib/content/contact';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';

const quickLinks = [
  { href: '/courses', label: 'คอร์สทั้งหมด' },
  { href: '/about', label: 'เกี่ยวกับเรา' },
  { href: '/hostinger', label: 'Hostinger (สปอนเซอร์)' },
  { href: '/contact', label: 'ติดต่อ' },
];

const supportLinks = [
  { href: '/faq', label: 'คำถามที่พบบ่อย' },
  { href: '/terms', label: 'เงื่อนไขการใช้งาน' },
  { href: '/privacy', label: 'นโยบายความเป็นส่วนตัว' },
];

const linkClass = 'inline-flex min-h-10 items-center py-1.5 text-sm leading-6 wrap-anywhere text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

export default function Footer() {
  return (
    <footer className="border-t border-border/80 bg-muted">
      <div className="container py-12 sm:py-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,.6fr))] lg:gap-12">
          <div className="max-w-xl">
            <Link href="/" className="inline-flex items-center gap-3 rounded-lg font-heading text-xl font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" aria-label="MilerDev หน้าแรก">
              <Image src="/milerdev-logo-transparent.png" alt="" width={48} height={48} className="size-12 object-contain" />
              <span translate="no">MilerDev</span>
            </Link>
            <p className="mt-5 max-w-md text-sm leading-7 text-muted-foreground">พื้นที่เรียนออนไลน์สำหรับพัฒนาทักษะการเขียนโปรแกรม จากความเข้าใจพื้นฐานไปสู่โปรเจกต์ที่นำไปต่อยอดได้จริง</p>
            <div role="group" className="mt-6 flex flex-wrap gap-3" aria-label="ช่องทางติดตาม MilerDev">
              <Button asChild variant="outline"><a href={FACEBOOK_PAGE_URL} target="_blank" rel="noopener noreferrer"><FacebookIcon />Facebook{' '}<span className="sr-only">(เปิดในแท็บใหม่)</span></a></Button>
              <Button asChild variant="outline"><a href="https://www.youtube.com/channel/UCeKE6wQHTt5JpS9_RsH4hrg" target="_blank" rel="noopener noreferrer"><YouTubeIcon />YouTube{' '}<span className="sr-only">(เปิดในแท็บใหม่)</span></a></Button>
              <Button asChild variant="outline"><a href="https://discord.gg/9Y5ZckGD2B" target="_blank" rel="noopener noreferrer"><DiscordIcon />Discord{' '}<span className="sr-only">(เปิดในแท็บใหม่)</span></a></Button>
            </div>
          </div>

          <nav aria-labelledby="footer-explore">
            <h2 id="footer-explore" className="mb-3 text-sm font-semibold">สำรวจ <span translate="no">MilerDev</span></h2>
            <ul className="flex flex-col gap-1">{quickLinks.map((link) => <li key={link.href}><Link className={linkClass} href={link.href}>{link.label}</Link></li>)}</ul>
          </nav>

          <nav aria-labelledby="footer-support">
            <h2 id="footer-support" className="mb-3 text-sm font-semibold">ข้อมูลและความช่วยเหลือ</h2>
            <ul className="flex flex-col gap-1">{supportLinks.map((link) => <li key={link.href}><Link className={linkClass} href={link.href}>{link.label}</Link></li>)}</ul>
          </nav>

          <div>
            <h2 className="mb-3 text-sm font-semibold">คุยกับเรา</h2>
            <div className="flex flex-col gap-2 text-sm leading-6 text-muted-foreground">
              <a className={linkClass} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
              <address className="not-italic">กรุงเทพมหานคร, ประเทศไทย</address>
              <p>จันทร์–ศุกร์<br />09:00–18:00 น.</p>
            </div>
          </div>
        </div>
        <Separator className="my-10" />
        <div className="flex flex-col gap-2 text-caption text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 <span translate="no">MilerDev</span>. สงวนลิขสิทธิ์ทั้งหมด</p>
          <p>เรียนให้เข้าใจ แล้วสร้างในแบบของคุณ</p>
        </div>
      </div>
    </footer>
  );
}

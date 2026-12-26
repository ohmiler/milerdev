import type { FAQItem } from '@/app/faq/faq-data';
import { FOUNDER } from '@/lib/content/founder';

/**
 * The /hostinger sponsor page. Hostinger sponsors the owner; every call to action goes to his affiliate
 * link. The copy states only what the owner told us or what hostinger.com/th says about a product:
 * no prices, discount sizes or plan features, because those change with Hostinger's promotions.
 */
export const HOSTINGER_PATH = '/hostinger';
export const HOSTINGER_AFFILIATE_URL = 'https://hostinger.com/milerdev';
/** A paid link: `sponsored` tells search engines so, `noopener` keeps the new tab away from this page. */
export const HOSTINGER_LINK_REL = 'sponsored noopener';

export const HOSTINGER_COUPON = {
  code: 'MILERDEV',
  terms: 'ใช้ได้เมื่อเลือกระยะเวลา 12 หรือ 24 เดือน ใช้กับระยะเวลา 1 เดือนไม่ได้',
  /** The same terms for the small card on Home. */
  shortTerms: 'โค้ดใช้ได้เมื่อเลือก 12 หรือ 24 เดือน',
} as const;

export const HOSTINGER_DISCLOSURE =
  'Hostinger เป็นสปอนเซอร์ของจารย์โอม ลิงก์และโค้ดในหน้านี้เป็นลิงก์ affiliate ถ้าคุณซื้อผ่านลิงก์หรือใช้โค้ด จารย์โอมจะได้ค่าคอมมิชชันจาก Hostinger';

const photoAlt = (pose: string) => `${FOUNDER.name} ใส่เสื้อ Hostinger ${pose}`;

/** The owner's sponsor photos, 1672 x 941 WebP. The subject stands right of centre in each. */
export const HOSTINGER_PHOTOS = {
  hero: { src: '/sponsors/hostinger/laptop-studio.webp', alt: photoAlt('ถือแล็ปท็อปในสตูดิโอสีม่วง') },
  steps: { src: '/sponsors/hostinger/presenting.webp', alt: photoAlt('ถือแล็ปท็อปและผายมือแนะนำ') },
  closing: { src: '/sponsors/hostinger/growth.webp', alt: photoAlt('ถือแล็ปท็อปหน้ากราฟที่กำลังขึ้น') },
} as const;

export type HostingerProductId = 'web-hosting' | 'web-apps' | 'vps' | 'n8n' | 'ai-builder' | 'domain';

export type HostingerProduct = {
  id: HostingerProductId;
  name: string;
  /** Who it suits, in the words of a MilerDev learner. */
  fit: string;
  description: string;
};

/** The products hostinger.com/th lists, in the order a learner meets them: first site, app, own server. */
export const HOSTINGER_PRODUCTS: readonly HostingerProduct[] = [
  {
    id: 'web-hosting',
    name: 'Web Hosting',
    fit: 'เว็บแรกหลังเรียน HTML CSS',
    description: 'พื้นที่วางเว็บแบบพร้อมใช้ อัปโหลดเว็บ HTML CSS JavaScript ที่ทำจากคอร์ส หรือติดตั้ง WordPress แล้วส่งลิงก์ให้คนอื่นเปิดดูได้',
  },
  {
    id: 'web-apps',
    name: 'โฮสติ้งเว็บแอป',
    fit: 'แอป React หรือ Next.js',
    description: 'สำหรับแอปที่ต้องรัน Node.js เช่น Next.js, React, Vite หรือ Express โดย deploy จาก GitHub หรือจากผู้ช่วยเขียนโค้ด AI',
  },
  {
    id: 'vps',
    name: 'VPS',
    fit: 'อยากดูแลเซิร์ฟเวอร์เอง',
    description: 'เซิร์ฟเวอร์เสมือนของคุณเอง ได้สิทธิ์ root ติดตั้ง Docker ฐานข้อมูล หรือ backend ที่เขียนเองได้ตามต้องการ',
  },
  {
    id: 'n8n',
    name: 'n8n บน VPS',
    fit: 'งานอัตโนมัติและ AI',
    description: 'โฮสต์ n8n บน VPS ของตัวเอง ต่อเวิร์กโฟลว์อัตโนมัติกับเครื่องมือ AI และระบบอื่นๆ แบบที่คุมเองได้ทั้งหมด',
  },
  {
    id: 'ai-builder',
    name: 'AI Builder และ Website Builder',
    fit: 'อยากได้เว็บเร็ว ยังไม่เขียนโค้ด',
    description: 'พิมพ์อธิบายสิ่งที่อยากได้ แล้วให้ AI สร้างเว็บหรือเว็บแอปให้ หรือเริ่มจากเทมเพลตแล้วลากวางเอง',
  },
  {
    id: 'domain',
    name: 'โดเมน',
    fit: 'ทุกเว็บที่อยากมีชื่อของตัวเอง',
    description: 'จดชื่อเว็บของคุณเอง เช่น yourname.com แล้วชี้มาที่เว็บที่คุณสร้าง แทนลิงก์ยาวๆ ที่จำยาก',
  },
];

export const HOSTINGER_STEPS = [
  { title: 'กดลิงก์ไปที่ Hostinger', detail: 'ปุ่มในหน้านี้เปิดเว็บ Hostinger ในแท็บใหม่' },
  { title: 'เลือกบริการและระยะเวลา', detail: 'เลือกบริการที่ตรงกับงาน แล้วเลือกระยะเวลา 12 หรือ 24 เดือน โค้ดใช้กับระยะเวลา 1 เดือนไม่ได้' },
  { title: `ใส่โค้ด ${HOSTINGER_COUPON.code} ตอนชำระเงิน`, detail: 'ใส่โค้ดในช่องคูปอง แล้วตรวจราคาสุดท้ายในหน้าชำระเงินก่อนจ่าย' },
] as const;

export const HOSTINGER_FAQ_ITEMS: readonly FAQItem[] = [
  {
    q: 'หน้านี้เป็นโฆษณาไหม?',
    a: `ใช่ ${HOSTINGER_DISCLOSURE}`,
  },
  {
    q: `โค้ด ${HOSTINGER_COUPON.code} ใช้ยังไง?`,
    a: `ใส่โค้ดในช่องคูปองตอนชำระเงินที่ Hostinger ${HOSTINGER_COUPON.terms} ส่วนลดที่ได้จริงดูได้ในหน้าชำระเงินก่อนจ่าย`,
  },
  {
    q: 'ราคาเท่าไหร่?',
    a: 'ราคาและโปรโมชันเป็นของ Hostinger และเปลี่ยนบ่อย หน้านี้จึงไม่ใส่ตัวเลข ดูราคาล่าสุดได้ที่เว็บ Hostinger',
  },
  {
    q: 'ต้องใช้ Hostinger ถึงจะเรียนคอร์สได้ไหม?',
    a: 'ไม่ต้อง คอร์สใน MilerDev สอนเขียนเว็บที่เอาไปวางบนโฮสติ้งเจ้าไหนก็ได้ Hostinger เป็นทางเลือกหนึ่งสำหรับคนที่ยังไม่มีที่วางเว็บ',
    link: { href: '/courses', label: 'ดูคอร์สทั้งหมด' },
  },
  {
    q: 'ใช้งาน Hostinger แล้วมีปัญหา ติดต่อใคร?',
    a: 'บัญชีและบริการอยู่กับ Hostinger โดยตรง ติดต่อฝ่ายช่วยเหลือของ Hostinger ได้เลย ส่วนคำถามเรื่องคอร์ส ทักมาที่ MilerDev ได้ตามปกติ',
    link: { href: '/contact', label: 'ติดต่อ MilerDev' },
  },
];

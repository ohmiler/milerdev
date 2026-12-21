// The founder and the studio photos, shown on Home and on the About page so the two never disagree.

import { FACEBOOK_PAGE_URL } from '@/lib/content/contact';

export const FOUNDER = {
  name: 'ปฏิภาณ เพ็งเภา',
  role: 'ผู้ก่อตั้งและผู้สอน MilerDev',
  // From the public YouTube channel on 2026-10-07: 196K subscribers and 3.7K videos. Rounded down
  // so the claim stays true as the channel grows; recheck the channel before changing the numbers.
  bio: 'สอนเขียนโปรแกรมภาษาไทยผ่านช่อง YouTube MilerDev ที่มีผู้ติดตามกว่า 190,000 คน และวิดีโอกว่า 3,700 คลิป คอร์สใน MilerDev คือการจัดลำดับความรู้เหล่านั้นให้เรียนต่อเนื่องจนสร้างงานได้จริง',
  channelStats: [
    { label: 'ผู้ติดตามบน YouTube', value: '190,000+' },
    { label: 'คลิปสอนบน YouTube', value: '3,700+' },
  ],
  photo: '/showcase/07-showcase-1024x768.webp',
  youtube: 'https://www.youtube.com/@MilerDev',
  facebook: FACEBOOK_PAGE_URL,
} as const;

// Real photos from talks, workshops and the recording studio, each described for what it shows.
export const STUDIO_PHOTOS = [
  {
    src: '/showcase/01-showcase-1024x768.webp',
    alt: 'MilerDev แบ่งปันประสบการณ์ด้านการพัฒนาซอฟต์แวร์บนเวที',
    caption: 'บรรยายบนเวที แบ่งปันประสบการณ์การพัฒนาซอฟต์แวร์',
  },
  {
    src: '/showcase/02-showcase-1024x768.webp',
    alt: 'ผู้เรียนฟังการบรรยายในเวิร์กช็อปการเขียนโปรแกรมของ MilerDev',
    caption: 'เวิร์กช็อปการเขียนโปรแกรมกับผู้เรียน',
  },
  {
    src: '/showcase/09-showcase-1024x768.webp',
    alt: 'เบื้องหลังการถ่ายทำบทเรียนในสตูดิโอ MilerDev',
    caption: 'เบื้องหลังการถ่ายทำบทเรียนในสตูดิโอ',
  },
] as const;

// Home (ADR 0021): the founder facing the camera fills the hero, the way channel viewers know him; the
// instructor section shows a talk, a workshop and the studio. Each photo appears once on the page.
export const HOME_HERO_PHOTO = {
  src: FOUNDER.photo,
  alt: `${FOUNDER.name} ผู้สอนของ MilerDev ในสตูดิโอ`,
} as const;

// The founder on stage, beside the instructor's story on a course page.
export const FOUNDER_STAGE_PHOTO = {
  src: '/showcase/01-showcase-1024x768.webp',
  alt: `${FOUNDER.name} บรรยายบนเวทีที่ iSchool KKU`,
} as const;

export const HOME_INSTRUCTOR_PHOTOS = [
  {
    src: '/showcase/03-showcase-1024x768.webp',
    alt: `${FOUNDER.name} ร่วมเวทีเสวนาในงาน National Coding Day 2023`,
  },
  {
    src: '/showcase/02-showcase-1024x768.webp',
    alt: 'ผู้เรียนฟังการบรรยายในเวิร์กช็อปการเขียนโปรแกรมของ MilerDev',
  },
  {
    src: '/showcase/09-showcase-1024x768.webp',
    alt: 'เบื้องหลังการถ่ายทำบทเรียนในสตูดิโอ MilerDev',
  },
] as const;

// The organisations' own logos, trimmed of outer margin with exact intrinsic dimensions for crisp rendering.
export const PARTNER_LOGOS = [
  { src: '/partners/01.png', alt: 'สมาคมโปรแกรมเมอร์ไทย', width: 240, height: 61, orientation: 'wide' },
  { src: '/partners/03.png', alt: 'FutureSkill', width: 240, height: 38, orientation: 'wide' },
  { src: '/partners/07.png', alt: 'SkillLane', width: 240, height: 86, orientation: 'wide' },
  { src: '/partners/02.png', alt: 'GetLinks', width: 240, height: 136, orientation: 'wide', boostContrast: true },
  { src: '/partners/04.png', alt: 'E Plus', width: 239, height: 216, orientation: 'crest' },
  { src: '/partners/05.png', alt: 'มหาวิทยาลัยขอนแก่น', width: 134, height: 240, orientation: 'crest' },
  { src: '/partners/06.png', alt: 'มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ', width: 240, height: 240, orientation: 'crest' },
  { src: '/partners/08.png', alt: 'มหาวิทยาลัยเทคโนโลยีราชมงคลรัตนโกสินทร์', width: 130, height: 240, orientation: 'crest' },
] as const;

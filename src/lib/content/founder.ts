// The founder and the studio photos, shown on Home and on the About page so the two never disagree.

import { FACEBOOK_PAGE_URL } from '@/lib/content/contact';

export const FOUNDER = {
  name: 'ปฏิภาณ เพ็งเภา',
  role: 'ผู้ก่อตั้งและผู้สอน MilerDev',
  // From the public YouTube channel on 2026-12-26: 201K subscribers and 3,875 videos. Rounded down
  // so the claim stays true as the channel grows; recheck the channel before changing the numbers.
  bio: 'สอนเขียนโปรแกรมภาษาไทยผ่านช่อง YouTube MilerDev ที่มีผู้ติดตามกว่า 200,000 คน และวิดีโอกว่า 3,800 คลิป คอร์สใน MilerDev คือการจัดลำดับความรู้เหล่านั้นให้เรียนต่อเนื่องจนสร้างงานได้จริง',
  channelStats: [
    { label: 'ผู้ติดตามบน YouTube', value: '200,000+' },
    { label: 'คลิปสอนบน YouTube', value: '3,800+' },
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

// Home (ADR 0028): the founder facing the camera, the way channel viewers know him, cut out of the studio
// photo (`FOUNDER.photo`) to stand on a plain panel; the instructor section shows a workshop, a panel talk
// and the studio. Each photo appears once on the page.
export const HOME_HERO_PHOTO = {
  src: '/images/home/founder-cutout.webp',
  alt: `จารย์โอม ${FOUNDER.name} ผู้สอนของ MilerDev`,
  width: 1200,
  height: 1432,
} as const;

// The founder on stage, beside the instructor's story on a course page.
export const FOUNDER_STAGE_PHOTO = {
  src: '/showcase/01-showcase-1024x768.webp',
  alt: `${FOUNDER.name} บรรยายบนเวทีที่ iSchool KKU`,
} as const;

export const HOME_INSTRUCTOR_PHOTOS = [
  {
    src: '/showcase/02-showcase-1024x768.webp',
    alt: 'จารย์โอมสอนในเวิร์กช็อปที่มีผู้เรียนนั่งล้อมวง',
  },
  {
    src: '/showcase/03-showcase-1024x768.webp',
    alt: `${FOUNDER.name} ร่วมเวทีเสวนาในงาน National Coding Day 2023`,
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

import { Metadata } from 'next';

import { buildPublicMetadata } from '@/lib/content/seo';

export const metadata: Metadata = buildPublicMetadata({
    title: 'คอร์สเขียนโปรแกรมออนไลน์ภาษาไทย',
    description: 'เลือกคอร์สเขียนโปรแกรมออนไลน์ภาษาไทย เปรียบเทียบเนื้อหา ราคา เวลาเรียน ผู้สอน และบทเรียนทดลองฟรี ครอบคลุม HTML CSS JavaScript React และ Web Development',
    ogDescription: 'เลือกคอร์สเขียนโปรแกรมออนไลน์ภาษาไทย เปรียบเทียบเนื้อหา ราคา เวลาเรียน ผู้สอน และบทเรียนทดลองฟรี ก่อนตัดสินใจลงทะเบียนเรียนกับ MilerDev',
    twitterDescription: 'เลือกคอร์สเขียนโปรแกรมออนไลน์ภาษาไทย เปรียบเทียบเนื้อหา ราคา เวลาเรียน ผู้สอน และบทเรียนทดลองฟรี ก่อนตัดสินใจลงทะเบียนเรียน',
    canonical: '/courses',
});

export default function CoursesLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}

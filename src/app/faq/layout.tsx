import { Metadata } from 'next';

import { buildPublicMetadata } from '@/lib/content/seo';

export const metadata: Metadata = buildPublicMetadata({
    title: 'คำถามที่พบบ่อยเกี่ยวกับคอร์สออนไลน์',
    description: 'คำตอบเรื่องการเริ่มเรียน คอร์สเขียนโปรแกรม การชำระเงิน บัญชี บทเรียนทดลอง และใบรับรองของ MilerDev พร้อมช่องทางติดต่อทีมเมื่อยังไม่พบคำตอบที่ต้องการ',
    canonical: '/faq',
});

export default function FaqLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}

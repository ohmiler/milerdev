import { Metadata } from 'next';

import { buildPublicMetadata } from '@/lib/content/seo';

export const metadata: Metadata = buildPublicMetadata({
    title: 'ติดต่อเรา',
    description: 'ติดต่อทีมงาน MilerDev สำหรับคำถาม ข้อเสนอแนะ หรือความร่วมมือทางธุรกิจ',
    canonical: '/contact',
});

export default function ContactLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}

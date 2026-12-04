import type { Metadata } from 'next';
import LearnerAccountShell from '@/components/account/LearnerAccountShell';
import { requireMember } from '@/lib/auth/member-access';
import { getOwnerCertificateCollection } from '@/lib/certificates/credentials';
import { readNavbarSession } from '@/lib/navbar-session';
import CertificateCollection from './CertificateCollection';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: 'ใบรับรองของฉัน',
  description: 'ดูและแชร์ใบรับรองจากคอร์สที่คุณเรียนจบ',
};

export const dynamic = 'force-dynamic';

export default async function UserCertificatesPage() {
  const member = await requireMember('/dashboard/certificates');
  const [initialData, initialSession] = await Promise.all([
    getOwnerCertificateCollection(member.id),
    readNavbarSession(),
  ]);

  return (
    <LearnerAccountShell
      current="certificates"
      initialSession={initialSession}
      title="ใบรับรองของฉัน"
      description="หลักฐานการเรียนจบที่ตรวจสอบได้ เปิดดูใบรับรองฉบับเต็มหรือคัดลอกลิงก์เพื่อแชร์ผลงานของคุณ"
    >
      <CertificateCollection key={member.id} initialData={initialData} />
    </LearnerAccountShell>
  );
}

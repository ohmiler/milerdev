import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'บันทึกกิจกรรมระบบ',
};

export default function AdminAuditLogsLayout({ children }: { children: React.ReactNode }) {
  return children;
}

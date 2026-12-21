import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'จัดการชุดคอร์ส',
};

export default function AdminBundlesLayout({ children }: { children: React.ReactNode }) {
  return children;
}

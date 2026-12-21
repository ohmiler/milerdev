import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'รายละเอียดผู้เรียน',
};

export default function AdminUserDetailLayout({ children }: { children: React.ReactNode }) {
  return children;
}

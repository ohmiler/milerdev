import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: {
    default: 'จัดการผู้เรียน',
    template: '%s | จัดการระบบ MilerDev',
  },
};

export default function AdminUsersLayout({ children }: { children: React.ReactNode }) {
  return children;
}

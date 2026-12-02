import {
  BookOpen,
  Boxes,
  CreditCard,
  FileBarChart,
  LayoutDashboard,
  Star,
  Users,
  type LucideIcon,
} from 'lucide-react';

const icons: Record<string, LucideIcon> = {
  bundles: Boxes,
  courses: BookOpen,
  dashboard: LayoutDashboard,
  payments: CreditCard,
  reports: FileBarChart,
  reviews: Star,
  users: Users,
};

export default function AdminNavIcon({ name, size = 18 }: { name: string; size?: number }) {
  const Icon = icons[name] || LayoutDashboard;
  return <Icon aria-hidden="true" size={size} strokeWidth={1.9} />;
}

import MainContent from '@/components/layout/MainContent';
import { Skeleton } from '@/components/ui/skeleton';

export default function SaleLoading() {
  return (
    <MainContent className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24" aria-busy="true" aria-live="polite">
        <span className="sr-only">กำลังโหลดข้อเสนอโปรโมชัน</span>
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div className="flex flex-col gap-4">
            <Skeleton className="h-6 w-36 rounded-full" />
            <Skeleton className="h-12 w-full max-w-xl" />
            <Skeleton className="h-6 w-full max-w-lg" />
            <div className="mt-2 flex gap-3">
              <Skeleton className="h-12 w-44 rounded-xl" />
              <Skeleton className="h-12 w-36 rounded-xl" />
            </div>
          </div>
          <Skeleton className="aspect-[16/10] w-full rounded-2xl" />
        </div>
        <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-80 w-full rounded-2xl" />
          ))}
        </div>
      </div>
    </MainContent>
  );
}

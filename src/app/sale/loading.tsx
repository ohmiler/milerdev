import DarkOpeningGround from '@/components/layout/DarkOpeningGround';
import Footer from '@/components/layout/Footer';
import MainContent from '@/components/layout/MainContent';
import Navbar from '@/components/layout/Navbar';
import { Skeleton } from '@/components/ui/skeleton';

export default function SaleLoading() {
  return (
    <>
      <Navbar />
      <MainContent className="min-h-screen overflow-x-clip bg-background text-foreground" aria-busy="true" aria-label="กำลังโหลดข้อเสนอโปรโมชัน">
        <p className="sr-only" role="status" aria-live="polite">กำลังโหลดข้อเสนอโปรโมชัน</p>
        <div aria-hidden="true" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-x-14">
            <DarkOpeningGround className="col-span-full row-span-2 row-start-1 lg:row-span-1 lg:row-start-1" />
            <div data-theme="dark" className="col-start-1 row-start-1 flex min-w-0 flex-col items-start gap-6 pt-8 pb-10 lg:self-center lg:pt-16 lg:pb-18">
              <Skeleton className="h-8 w-48 rounded-full" />
              <Skeleton className="h-24 w-full max-w-lg" />
              <Skeleton className="h-14 w-full max-w-xl" />
              <Skeleton className="h-16 w-80 max-w-full rounded-2xl" />
              <div className="flex w-full flex-col gap-3 sm:flex-row">
                <Skeleton className="h-13 w-full sm:w-56" />
                <Skeleton className="h-13 w-full sm:w-44" />
              </div>
            </div>
            <Skeleton className="col-start-1 row-start-2 mb-11 aspect-[13/10] w-full rounded-2xl border border-navy-border bg-navy-raised lg:col-start-2 lg:row-start-1 lg:mt-16 lg:mb-18 lg:self-center" />
          </div>
          <div className="grid gap-6 py-16 sm:grid-cols-2 lg:grid-cols-3 lg:py-24">
            {[1, 2, 3].map((item) => <Skeleton key={item} className="h-80 w-full rounded-2xl" />)}
          </div>
        </div>
      </MainContent>
      <Footer />
    </>
  );
}

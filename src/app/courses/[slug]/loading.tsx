import DarkOpeningGround from '@/components/layout/DarkOpeningGround';
import MainContent from '@/components/layout/MainContent';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import CourseDetailSection from '@/components/course/CourseDetailSection';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export default function CourseDetailLoading() {
  return (
    <>
      <Navbar />
      <MainContent className="min-h-screen overflow-x-clip bg-background" aria-busy="true" aria-label="กำลังโหลดรายละเอียดคอร์ส">
        <p className="sr-only" role="status" aria-live="polite">กำลังโหลดรายละเอียดคอร์ส</p>
        <div aria-hidden="true" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-x-16">
            <DarkOpeningGround className="col-span-full row-span-2 row-start-1 lg:row-span-1 lg:row-start-1" />
            <header data-theme="dark" className="col-start-1 row-start-2 flex min-w-0 flex-col items-start gap-6 pt-6 pb-8 lg:row-start-1 lg:py-10">
              <Skeleton className="hidden h-4 w-60 max-w-full sm:block" />
              <Skeleton className="h-14 w-full max-w-2xl" />
              <Skeleton className="h-12 w-full max-w-xl" />
              <div className="grid w-full grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
                {[1, 2, 3, 4].map((item) => (
                  <div key={item} className="grid gap-2 bg-navy-raised px-4 py-4 sm:px-5">
                    <Skeleton className="size-5 rounded-md" />
                    <Skeleton className="h-7 w-16" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-3.5">
                <Skeleton className="size-12 rounded-full" />
                <div className="grid gap-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-4 w-56" />
                </div>
              </div>
            </header>

            <aside className="contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block lg:py-10">
              <Card className="gap-0 border-0 py-0 max-lg:contents lg:sticky lg:top-24 lg:shadow-[var(--academy-shadow-card)]">
                <Skeleton className="col-start-1 row-start-1 mt-5 aspect-video w-full rounded-2xl max-lg:bg-navy-raised sm:mt-8 lg:mt-0 lg:rounded-none" />
                <CardContent className="grid gap-4 rounded-2xl bg-card p-6 max-lg:mt-8 max-lg:border lg:rounded-none">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-12 w-40" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                  <div className="grid gap-2.5 border-t pt-4">
                    {[1, 2, 3, 4].map((item) => <Skeleton className="h-5 w-4/5" key={item} />)}
                  </div>
                </CardContent>
              </Card>
            </aside>

            <div className="mt-10 min-w-0 lg:col-start-1 lg:row-start-2 lg:mt-0">
              <div className="flex gap-6 overflow-hidden border-b py-3.5">
                {[1, 2, 3, 4, 5].map((item) => <Skeleton className="h-6 w-20 shrink-0" key={item} />)}
              </div>
              <CourseDetailSection id="course-overview-loading" title="สิ่งที่คุณจะได้เรียนรู้">
                <div className="grid gap-5 md:grid-cols-2">
                  {[1, 2].map((item) => <Skeleton className="h-48 w-full" key={item} />)}
                </div>
              </CourseDetailSection>
            </div>
          </div>

          <CourseDetailSection id="course-curriculum-loading" title="บทเรียนทั้งหมด" className="border-t">
            <div className="grid gap-2">
              {[1, 2, 3, 4, 5].map((item) => <Skeleton className="h-16 w-full" key={item} />)}
            </div>
          </CourseDetailSection>
        </div>
      </MainContent>
      <Footer />
    </>
  );
}

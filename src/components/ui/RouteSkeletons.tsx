import MainContent from '@/components/layout/MainContent';
import Footer from '@/components/layout/Footer';
import Navbar from '@/components/layout/Navbar';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export function CatalogRouteSkeleton({ label = 'กำลังโหลดรายการ' }: { label?: string }) {
  return (
    <>
      <Navbar />
      <MainContent className="min-h-screen bg-[var(--academy-canvas)]" aria-busy="true" aria-label={label}>
        <p className="sr-only" role="status" aria-live="polite">{label}</p>
        <div aria-hidden="true">
          <header className="border-b bg-background">
            <div className="container flex flex-col gap-5 py-8 lg:py-10">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
                <div className="grid gap-3">
                  <Skeleton className="h-12 w-64 max-w-full" />
                  <Skeleton className="h-6 w-[28rem] max-w-full" />
                </div>
                <Skeleton className="h-12 w-full lg:max-w-sm" />
              </div>
              <div className="flex gap-2 overflow-hidden">
                {[1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="h-11 w-24 shrink-0 rounded-full" />)}
              </div>
            </div>
          </header>
          <section className="py-6 sm:py-8">
            <div className="container">
              <div className="mb-6 flex items-center justify-between gap-3">
                <Skeleton className="h-7 w-36" />
                <Skeleton className="h-10 w-44" />
              </div>
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((item) => (
                  <Card className="gap-0 overflow-hidden py-0" key={item}>
                    <Skeleton className="aspect-video w-full rounded-none" />
                    <CardContent className="grid gap-4 p-5 sm:p-6">
                      <Skeleton className="h-4 w-24" />
                      <Skeleton className="h-7 w-full" />
                      <Skeleton className="h-4 w-5/6" />
                      <Skeleton className="mt-4 h-9 w-full" />
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </section>
        </div>
      </MainContent>
      <Footer />
    </>
  );
}

export function ProofRouteSkeleton({ label = 'กำลังตรวจสอบรายการ' }: { label?: string }) {
  return (
    <>
      <Navbar />
      <MainContent className="min-h-screen bg-muted/20 py-10" aria-busy="true" aria-label={label}>
        <p className="sr-only" role="status" aria-live="polite">{label}</p>
        <div aria-hidden="true" className="mx-auto max-w-5xl px-4 sm:px-6">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="mt-4 h-12 w-[36rem] max-w-full" />
          <Skeleton className="mt-4 h-5 w-[28rem] max-w-full" />
          <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Card className="gap-0 overflow-hidden py-0">
              <Skeleton className="aspect-[16/8] w-full rounded-none" />
              <CardContent className="grid gap-4 p-6">
                <Skeleton className="h-7 w-3/4" />
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
            <Card className="h-fit">
              <CardContent className="grid gap-4 p-6">
                <Skeleton className="h-6 w-28" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-10 w-full" />
              </CardContent>
            </Card>
          </div>
        </div>
      </MainContent>
      <Footer />
    </>
  );
}

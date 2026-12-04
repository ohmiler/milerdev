import MainContent from '@/components/layout/MainContent';
import Footer from '@/components/layout/Footer';
import Navbar from '@/components/layout/Navbar';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export function CatalogRouteSkeleton({ label = 'กำลังโหลดรายการ' }: { label?: string }) {
  return (
    <>
      <Navbar />
      <MainContent className="min-h-screen bg-background" aria-busy="true" aria-label={label}>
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
      <MainContent className="min-h-screen bg-muted py-10" aria-busy="true" aria-label={label}>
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

export function BundleDetailSkeleton({ label = 'กำลังโหลดชุดคอร์ส' }: { label?: string }) {
  return (
    <>
      <Navbar />
      <MainContent className="min-h-screen bg-background text-foreground" aria-busy="true" aria-label={label}>
        <p className="sr-only" role="status" aria-live="polite">{label}</p>
        <div aria-hidden="true">
          <header className="border-b bg-background">
            <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
              <Skeleton className="mb-8 h-4 w-52" />
              <div className="flex flex-col gap-8">
                <div>
                  <Skeleton className="h-6 w-36 rounded-full" />
                  <Skeleton className="mt-4 h-12 w-[34rem] max-w-full" />
                  <Skeleton className="mt-4 h-6 w-[30rem] max-w-full" />
                </div>
                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border/80 bg-border lg:grid-cols-4">
                  {[1, 2, 3, 4].map((item) => (
                    <div key={item} className="flex flex-col gap-2 bg-card px-4 py-4 sm:px-5">
                      <Skeleton className="size-5 rounded-md" />
                      <Skeleton className="h-6 w-24" />
                      <Skeleton className="h-4 w-16" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </header>

          <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_23rem]">
              <div className="min-w-0">
                <div className="mb-7 grid gap-2">
                  <Skeleton className="h-9 w-64 max-w-full" />
                  <Skeleton className="h-5 w-80 max-w-full" />
                </div>
                <div className="grid gap-5">
                  {[1, 2, 3].map((item) => (
                    <Card key={item} className="gap-0 overflow-hidden py-0">
                      <div className="grid sm:grid-cols-[12rem_minmax(0,1fr)]">
                        <Skeleton className="aspect-[16/9] w-full rounded-none sm:aspect-auto sm:min-h-52" />
                        <div className="flex flex-col">
                          <CardHeader className="gap-2 pt-5">
                            <div className="flex gap-2">
                              <Skeleton className="h-6 w-24 rounded-full" />
                              <Skeleton className="h-6 w-28 rounded-full" />
                            </div>
                            <Skeleton className="h-6 w-3/4" />
                            <Skeleton className="h-4 w-full" />
                          </CardHeader>
                          <CardContent className="mt-3 flex gap-4">
                            <Skeleton className="h-4 w-20" />
                            <Skeleton className="h-4 w-24" />
                          </CardContent>
                          <CardFooter className="mt-5 justify-between border-t py-5">
                            <Skeleton className="h-5 w-28" />
                            <Skeleton className="h-5 w-24" />
                          </CardFooter>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>

              <aside className="lg:sticky lg:top-24 lg:self-start">
                <Card className="border-border/80">
                  <CardHeader className="border-b border-border/60 pb-4">
                    <Skeleton className="h-7 w-36" />
                  </CardHeader>
                  <CardContent className="flex flex-col gap-5 pt-5">
                    <div className="grid gap-2">
                      <Skeleton className="h-9 w-36" />
                      <Skeleton className="h-4 w-48" />
                    </div>
                    <div className="grid gap-3">
                      {[1, 2, 3, 4].map((row) => (
                        <div key={row} className="flex justify-between gap-4">
                          <Skeleton className="h-4 w-24" />
                          <Skeleton className="h-4 w-20" />
                        </div>
                      ))}
                    </div>
                    <Skeleton className="h-11 w-full rounded-xl" />
                  </CardContent>
                  <CardFooter className="border-t border-border/60 pt-4">
                    <Skeleton className="mx-auto h-4 w-56 max-w-full" />
                  </CardFooter>
                </Card>
              </aside>
            </div>
          </section>
        </div>
      </MainContent>
      <Footer />
    </>
  );
}

export function CertificateRouteSkeleton({ label = 'กำลังตรวจสอบใบรับรอง' }: { label?: string }) {
  return (
    <>
      <Navbar />
      <MainContent className="min-h-screen bg-muted py-10 sm:py-14" aria-busy="true" aria-label={label}>
        <p className="sr-only" role="status" aria-live="polite">{label}</p>
        <div aria-hidden="true" className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <header className="mb-10 grid gap-6 border-b border-border/80 pb-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end">
            <div>
              <Skeleton className="h-12 w-64 max-w-full" />
              <Skeleton className="mt-4 h-5 w-[28rem] max-w-full" />
            </div>
            <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-card p-4">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
          </header>

          <Card className="gap-0 overflow-hidden rounded-2xl border-border/80 py-0 shadow-[var(--academy-shadow-card)]">
            <div className="flex min-h-56 flex-col justify-between gap-6 border-b border-border/60 bg-navy p-6 sm:p-9">
              <div className="flex items-center gap-3">
                <Skeleton className="size-9 rounded-lg bg-white/15" />
                <Skeleton className="h-4 w-32 bg-white/15" />
              </div>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="grid gap-2">
                  <Skeleton className="h-4 w-44 bg-white/15" />
                  <Skeleton className="h-9 w-72 max-w-full bg-white/15" />
                </div>
                <Skeleton className="h-4 w-36 bg-white/15" />
              </div>
            </div>

            <CardContent className="flex flex-col items-center gap-4 px-6 py-10 text-center sm:px-14 sm:py-14">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-10 w-64 max-w-full" />
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-80 max-w-full" />
              <Skeleton className="my-2 h-px w-full max-w-xl" />
              <div className="grid w-full max-w-2xl gap-4 pt-2 sm:grid-cols-3">
                {[1, 2, 3].map((item) => (
                  <div key={item} className="flex flex-col items-center gap-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-5 w-32" />
                  </div>
                ))}
              </div>
            </CardContent>

            <CardFooter className="flex flex-wrap justify-between gap-4 border-t border-border/60 px-6 py-5 sm:px-10">
              <div className="grid gap-1.5">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-5 w-24" />
              </div>
              <div className="grid gap-1.5">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-5 w-36" />
              </div>
            </CardFooter>
          </Card>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Skeleton className="h-11 w-36 rounded-xl" />
            <Skeleton className="h-11 w-32 rounded-xl" />
            <Skeleton className="h-11 w-36 rounded-xl" />
            <Skeleton className="h-11 w-36 rounded-xl" />
          </div>
        </div>
      </MainContent>
      <Footer />
    </>
  );
}

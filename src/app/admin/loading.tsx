import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export default function AdminLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="กำลังโหลดหน้าผู้ดูแลระบบ"
      className="grid gap-6"
      data-admin-loading
    >
      <p className="sr-only">กำลังโหลดข้อมูลผู้ดูแลระบบ กรุณารอสักครู่</p>

      <div aria-hidden="true" className="grid gap-6">
        <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid gap-2.5">
            <Skeleton className="h-3.5 w-28 bg-border/70" />
            <Skeleton className="h-8 w-56 max-w-full bg-border/70" />
            <Skeleton className="h-4 w-96 max-w-full bg-border/60" />
          </div>
          <Skeleton className="h-10 w-32 bg-border/70" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((item) => (
            <Card key={item} size="sm" className="gap-3 rounded-xl shadow-none">
              <CardHeader className="flex flex-row items-start justify-between gap-3 pb-0">
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-7 w-20" />
                </div>
                <Skeleton className="size-9 shrink-0 rounded-lg" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-3.5 w-36" />
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="gap-4 rounded-xl shadow-none">
          <CardHeader className="border-b border-border pb-4">
            <div className="grid gap-2">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            {[1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 first:pt-0 last:border-0 last:pb-0"
              >
                <div className="grid min-w-0 flex-1 gap-2">
                  <Skeleton className="h-4 w-56 max-w-full" />
                  <Skeleton className="h-3.5 w-36 max-w-full" />
                </div>
                <Skeleton className="h-6 w-20 rounded-full" />
                <Skeleton className="h-8 w-24 rounded-lg" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

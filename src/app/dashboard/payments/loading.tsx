import LearnerAccountShell from '@/components/account/LearnerAccountShell';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export default function PaymentsLoading() {
  return (
    <LearnerAccountShell
      current="payments"
      title="ประวัติการชำระเงิน"
      description="ติดตามยอดชำระ วิธีชำระ และสถานะของทุกรายการที่เชื่อมกับบัญชีผู้เรียนของคุณ"
    >
      <div className="flex flex-col gap-8" role="status" aria-live="polite" aria-busy="true" aria-label="กำลังโหลดประวัติการชำระเงิน">
        <p className="sr-only">กำลังโหลดรายการชำระเงิน กรุณารอสักครู่</p>
        <div aria-hidden="true" className="flex flex-col gap-8">
          <div className="grid gap-4 sm:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <Card key={item} size="sm">
                <CardHeader className="gap-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-8 w-28" />
                </CardHeader>
              </Card>
            ))}
          </div>
          <div className="flex flex-col gap-4">
            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-6 w-32 rounded-full" />
                <Skeleton className="h-7 w-36" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
            <div className="grid gap-3">
              {[1, 2].map((item) => (
                <Card key={item} size="sm">
                  <CardHeader className="gap-2">
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-1/3" />
                  </CardHeader>
                  <CardContent className="flex flex-wrap justify-between gap-3">
                    <Skeleton className="h-6 w-28 rounded-full" />
                    <Skeleton className="h-5 w-24" />
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </div>
      </div>
    </LearnerAccountShell>
  );
}

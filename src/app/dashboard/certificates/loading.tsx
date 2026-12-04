import LearnerAccountShell from '@/components/account/LearnerAccountShell';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export default function CertificatesLoading() {
  return (
    <LearnerAccountShell
      current="certificates"
      title="ใบรับรองของฉัน"
      description="หลักฐานการเรียนจบที่ตรวจสอบได้ เปิดดูใบรับรองฉบับเต็มหรือคัดลอกลิงก์เพื่อแชร์ผลงานของคุณ"
    >
      <section className="flex flex-col gap-4" role="status" aria-live="polite" aria-busy="true" aria-label="กำลังโหลดใบรับรอง">
        <p className="sr-only">กำลังโหลดใบรับรอง กรุณารอสักครู่</p>
        <div aria-hidden="true" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-6 w-36 rounded-full" />
              <Skeleton className="h-7 w-40" />
            </div>
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="grid gap-3">
            {[1, 2].map((item) => (
              <Card key={item} size="sm">
                <CardHeader className="gap-2">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-44" />
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  <Skeleton className="h-6 w-24 rounded-full" />
                  <Skeleton className="h-4 w-56 max-w-full" />
                  <Skeleton className="h-4 w-44 max-w-full" />
                </CardContent>
                <CardFooter className="gap-2">
                  <Skeleton className="h-11 w-40 rounded-xl" />
                  <Skeleton className="h-11 w-36 rounded-xl" />
                </CardFooter>
              </Card>
            ))}
          </div>
        </div>
      </section>
    </LearnerAccountShell>
  );
}

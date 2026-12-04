import LearnerAccountShell from '@/components/account/LearnerAccountShell';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export default function ProfileLoading() {
  return (
    <LearnerAccountShell
      current="profile"
      title="บัญชีของฉัน"
      description="ชื่อที่ใช้ในบัญชีและบนใบรับรอง และวิธีเข้าสู่ระบบของคุณ"
    >
      <div role="status" aria-busy="true" aria-label="กำลังโหลดโปรไฟล์">
        <p className="sr-only" role="status" aria-live="polite">กำลังโหลดโปรไฟล์</p>
        {/* Matches the merged identity card, profile name form card, and sign-in settings card. */}
        <div aria-hidden="true" className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-4">
                <Skeleton className="size-10 shrink-0 rounded-full" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="h-6 w-44 max-w-full" />
                  <Skeleton className="h-4 w-56 max-w-full" />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 sm:grid-cols-3">
                {[1, 2, 3].map((item) => (
                  <div key={item} className="grid gap-2">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-6 w-20" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="gap-2">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </CardHeader>
            <CardContent className="grid gap-5">
              <div className="grid gap-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-11 w-full" />
                <Skeleton className="h-4 w-80 max-w-full" />
              </div>
              <div className="grid gap-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-5 w-52 max-w-full" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <Skeleton className="h-11 w-40" />
                <Skeleton className="h-11 w-32" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="gap-2">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-14 w-full" />
            </CardContent>
          </Card>
        </div>
      </div>
    </LearnerAccountShell>
  );
}

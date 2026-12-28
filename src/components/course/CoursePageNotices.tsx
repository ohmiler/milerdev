'use client';

import { useSearchParams } from 'next/navigation';
import PaymentCancellationNotice from '@/components/checkout/PaymentCancellationNotice';
import CourseAccessDeniedNotice from '@/components/course/CourseAccessDeniedNotice';

export default function CoursePageNotices() {
  const searchParams = useSearchParams();
  const cancelled = searchParams.get('payment') === 'cancelled';
  const accessDenied = searchParams.get('access') === 'denied';

  if (!cancelled && !accessDenied) {
    return null;
  }

  return (
    // The notices sit between the black bar and the page's black opening.
    <div className="bg-navy">
      {cancelled ? <PaymentCancellationNotice /> : null}
      {accessDenied ? <CourseAccessDeniedNotice /> : null}
    </div>
  );
}

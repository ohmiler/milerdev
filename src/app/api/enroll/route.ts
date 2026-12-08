import { handleFreeCourseEnrollment } from '@/lib/commerce/free-enrollment-handler';

// POST /api/enroll - Enroll in a free course (including active 0-THB promotions)
export async function POST(request: Request) {
  return handleFreeCourseEnrollment(request, {
    rateLimitPrefix: 'enroll',
    locale: 'en',
    responseShape: 'enrollment',
    emailAction: 'enroll.email_failed',
    errorAction: 'enroll.create_failed',
  });
}

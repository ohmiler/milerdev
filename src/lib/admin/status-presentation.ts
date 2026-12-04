import type { CourseStatus } from '@/lib/courses/lifecycle';

export type AdminStatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface StatusPresentation {
  label: string;
  tone: AdminStatusTone;
  detail: string;
}

export const COURSE_STATUS_PRESENTATION: Record<CourseStatus, StatusPresentation> = {
  draft: {
    label: 'แบบร่าง',
    tone: 'warning',
    detail: 'ยังไม่เผยแพร่',
  },
  published: {
    label: 'เผยแพร่',
    tone: 'success',
    detail: 'ผู้เยี่ยมชมมองเห็นและซื้อได้',
  },
  archived: {
    label: 'เก็บเข้าคลัง',
    tone: 'neutral',
    detail: 'หยุดขายใหม่',
  },
};

export function getCourseStatusPresentation(status: CourseStatus): StatusPresentation {
  return COURSE_STATUS_PRESENTATION[status] ?? COURSE_STATUS_PRESENTATION.draft;
}

export function formatCourseStatusSuffix(status: CourseStatus): string {
  if (status === 'draft') return ' (แบบร่าง)';
  if (status === 'archived') return ' (เก็บเข้าคลัง)';
  return '';
}

export interface PromoPricingEvaluation {
  hasPromoInput: boolean;
  hasValidPromo: boolean;
  discountPercent: number;
  error: string | null;
}

/**
 * Validates promotional pricing against the regular course price so UI badges
 * and form submission never display or save invalid / negative discounts.
 */
export function evaluatePromoPricing(
  priceInput: string,
  promoPriceInput: string,
): PromoPricingEvaluation {
  const rawPromo = promoPriceInput.trim();
  if (!rawPromo) {
    return {
      hasPromoInput: false,
      hasValidPromo: false,
      discountPercent: 0,
      error: null,
    };
  }

  const price = Number(priceInput || 0);
  const promoPrice = Number(rawPromo);

  if (!Number.isFinite(promoPrice) || promoPrice <= 0) {
    return {
      hasPromoInput: true,
      hasValidPromo: false,
      discountPercent: 0,
      error: 'ราคาโปรโมชั่นต้องมากกว่า 0 บาท หรือเว้นว่างหากไม่มีโปรโมชั่น',
    };
  }

  if (!Number.isFinite(price) || price <= 0) {
    return {
      hasPromoInput: true,
      hasValidPromo: false,
      discountPercent: 0,
      error: 'คอร์สฟรีไม่สามารถตั้งราคาโปรโมชั่นได้',
    };
  }

  if (promoPrice >= price) {
    return {
      hasPromoInput: true,
      hasValidPromo: false,
      discountPercent: 0,
      error: 'ราคาโปรโมชั่นต้องน้อยกว่าราคาหลัก',
    };
  }

  const discountPercent = Math.max(0, Math.round((1 - promoPrice / price) * 100));
  return {
    hasPromoInput: true,
    hasValidPromo: true,
    discountPercent,
    error: null,
  };
}

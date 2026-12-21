import type { AdminTone } from '@/components/admin/ui/AdminOperations';

export type AdminPaymentStatus = 'pending' | 'completed' | 'failed' | 'refunded' | 'verifying';

export interface AdminPaymentStatusPresentation {
  label: string;
  tone: AdminTone;
}

export const ADMIN_PAYMENT_STATUS_MAP: Record<AdminPaymentStatus, AdminPaymentStatusPresentation> = {
  completed: { label: 'สำเร็จ', tone: 'success' },
  verifying: { label: 'กำลังตรวจสอบ', tone: 'warning' },
  pending: { label: 'รอดำเนินการ', tone: 'warning' },
  failed: { label: 'ล้มเหลว', tone: 'danger' },
  refunded: { label: 'คืนเงินแล้ว', tone: 'neutral' },
};

export function getAdminPaymentStatusPresentation(status: string): AdminPaymentStatusPresentation {
  if (status in ADMIN_PAYMENT_STATUS_MAP) {
    return ADMIN_PAYMENT_STATUS_MAP[status as AdminPaymentStatus];
  }
  return { label: status, tone: 'neutral' };
}

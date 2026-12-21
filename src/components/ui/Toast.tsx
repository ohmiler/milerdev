'use client';

import { toast } from 'sonner';

export type ToastType = 'success' | 'error' | 'info';
export const TOAST_LIFETIME_MS = 3000;
export const ERROR_TOAST_LIFETIME_MS = 5000;

export function toastDurationFor(type: ToastType): number {
  return type === 'error' ? ERROR_TOAST_LIFETIME_MS : TOAST_LIFETIME_MS;
}

export function showToast(
  message: string,
  type: ToastType = 'info',
  options?: { description?: string },
) {
  toast[type](message, {
    duration: toastDurationFor(type),
    ...(options?.description ? { description: options.description } : {}),
  });
}

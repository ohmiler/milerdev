export const THAI_TIME_ZONE = 'Asia/Bangkok';

export function formatThaiDate(
  value: Date | string | null | undefined,
  options?: Intl.DateTimeFormatOptions,
): string {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';

  return date.toLocaleDateString('th-TH', {
    timeZone: THAI_TIME_ZONE,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    ...options,
  });
}

export function formatThaiShortDate(value: Date | string | null | undefined): string {
  return formatThaiDate(value, { month: 'short' });
}

export function formatThaiMonthYear(value: Date | string | null | undefined): string {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';

  return date.toLocaleDateString('th-TH', {
    timeZone: THAI_TIME_ZONE,
    year: 'numeric',
    month: 'short',
  });
}

export function formatThaiDateTime(
  value: Date | string | null | undefined,
  fallback = 'ไม่ทราบเวลา',
): string {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;

  return date.toLocaleString('th-TH', {
    timeZone: THAI_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatThaiShortDateTime(
  value: Date | string | null | undefined,
  fallback = '-',
  options?: { includeSeconds?: boolean },
): string {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;

  return date.toLocaleString('th-TH', {
    timeZone: THAI_TIME_ZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(options?.includeSeconds ? { second: '2-digit' } : {}),
  });
}

export function formatTHB(amount: number | string | null | undefined): string {
  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: 'THB',
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));
}

export function formatTHBExact(
  amount: number | string | null | undefined,
  currency = 'THB',
): string {
  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: currency || 'THB',
  }).format(Number(amount || 0));
}

/**
 * Parses admin duration inputs in `hh:mm:ss`, `mm:ss`, or decimal minutes (e.g. `12.5`)
 * into whole non-negative seconds without truncating hours on `hh:mm:ss`.
 */
export function parseDurationInput(raw: string): number {
  const value = raw.trim();
  if (!value) return 0;

  if (value.includes(':')) {
    const parts = value.split(':').map((part) => Number.parseInt(part, 10) || 0);
    if (parts.length === 3) {
      const [hours, minutes, seconds] = parts;
      return Math.max(0, hours * 3600 + minutes * 60 + seconds);
    }
    const [minutes, seconds] = parts;
    return Math.max(0, minutes * 60 + (seconds ?? 0));
  }

  const parsedMinutes = Number.parseFloat(value);
  if (!Number.isFinite(parsedMinutes) || parsedMinutes <= 0) return 0;
  return Math.round(parsedMinutes * 60);
}

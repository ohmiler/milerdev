import { describe, expect, it } from 'vitest';
import {
  formatThaiDate,
  formatThaiDateTime,
  formatThaiMonthYear,
  formatThaiShortDate,
  formatTHB,
  parseDurationInput,
} from '@/lib/format';

describe('Thai formatters and duration parsing', () => {
  it('formats timestamps consistently in Asia/Bangkok even across midnight UTC', () => {
    // 2026-05-10T18:30:00Z is 2026-05-11 01:30 ICT (11 พฤษภาคม 2569)
    const utcEvening = '2026-05-10T18:30:00.000Z';
    expect(formatThaiDate(utcEvening)).toContain('11');
    expect(formatThaiShortDate(utcEvening)).toContain('11');
    expect(formatThaiMonthYear(utcEvening)).toContain('2569');
    expect(formatThaiDateTime(utcEvening)).toContain('01:30');
  });

  it('handles empty or invalid date inputs safely', () => {
    expect(formatThaiDate(null)).toBe('-');
    expect(formatThaiDate('invalid-date')).toBe('-');
    expect(formatThaiDateTime(null)).toBe('ไม่ทราบเวลา');
  });

  it('formats THB amounts cleanly', () => {
    expect(formatTHB(1990)).toContain('1,990');
    expect(formatTHB('0')).toContain('0');
  });

  it('parses hh:mm:ss, mm:ss, and decimal minutes without truncating hours', () => {
    expect(parseDurationInput('1:05:30')).toBe(3930);
    expect(parseDurationInput('10:30')).toBe(630);
    expect(parseDurationInput('12.5')).toBe(750);
    expect(parseDurationInput('0:00')).toBe(0);
    expect(parseDurationInput('')).toBe(0);
    expect(parseDurationInput('-5')).toBe(0);
  });
});

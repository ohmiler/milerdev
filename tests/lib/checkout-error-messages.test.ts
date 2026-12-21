import { describe, expect, it } from 'vitest';
import { formatCheckoutErrorMessage } from '@/lib/checkout-error-messages';

describe('formatCheckoutErrorMessage', () => {
  const fallback = 'ยังเริ่มรายการไม่ได้ กรุณาตรวจสอบรายการอีกครั้ง';

  it.each([
    ['BUNDLE_NOT_READY', 'ชุดคอร์สนี้ยังไม่พร้อมเปิดให้ลงทะเบียนเรียน กรุณากลับมาตรวจสอบอีกครั้งภายหลัง'],
    ['COURSE_NOT_READY', 'คอร์สนี้ยังไม่พร้อมเปิดให้ลงทะเบียนเรียน กรุณากลับมาตรวจสอบอีกครั้งภายหลัง'],
    ['Unauthorized', 'กรุณาเข้าสู่ระบบก่อนดำเนินการ'],
    ['Already enrolled', 'คุณลงทะเบียนรายการนี้แล้ว สามารถเข้าเรียนได้จากหน้าการเรียนของฉัน'],
    ['Already enrolled in this course', 'คุณลงทะเบียนคอร์สนี้แล้ว สามารถเข้าเรียนได้จากหน้าการเรียนของฉัน'],
    ['ALREADY_ENROLLED', 'คุณลงทะเบียนรายการนี้แล้ว สามารถเข้าเรียนได้จากหน้าการเรียนของฉัน'],
    ['Bundle not available', 'ชุดคอร์สนี้ยังไม่เปิดให้ลงทะเบียนเรียนในขณะนี้'],
    ['BUNDLE_NOT_AVAILABLE', 'ชุดคอร์สนี้ยังไม่เปิดให้ลงทะเบียนเรียนในขณะนี้'],
    ['COURSE_NOT_AVAILABLE', 'คอร์สนี้ยังไม่เปิดให้ลงทะเบียนเรียนในขณะนี้'],
    ['This course is free', 'คอร์สนี้เปิดให้เรียนฟรี กรุณาตรวจสอบรายการอีกครั้งเพื่อลงทะเบียนเรียนฟรี'],
    ['This bundle is free', 'ชุดคอร์สนี้เปิดให้เรียนฟรี กรุณาตรวจสอบรายการอีกครั้งเพื่อลงทะเบียนเรียนฟรี'],
    ['PAYMENT_AMOUNT_INVALID', 'ยอดชำระไม่ถูกต้อง กรุณาตรวจสอบรายการอีกครั้ง'],
    ['Failed to create checkout session', 'ไม่สามารถเริ่มหน้าชำระเงินได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'],
    ['Failed to create payment intent', 'ไม่สามารถสร้างรายการพร้อมเพย์ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'],
    ['Failed to enroll', 'ไม่สามารถลงทะเบียนได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'],
    ['Failed to enroll in bundle', 'ไม่สามารถลงทะเบียนชุดคอร์สได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'],
  ])('maps known English API error %s to natural Thai', (rawError, expected) => {
    expect(formatCheckoutErrorMessage(rawError, fallback)).toBe(expected);
  });

  it('matches known error codes case-insensitively and trims whitespace', () => {
    expect(formatCheckoutErrorMessage('  bundle_not_ready  ', fallback)).toBe(
      'ชุดคอร์สนี้ยังไม่พร้อมเปิดให้ลงทะเบียนเรียน กรุณากลับมาตรวจสอบอีกครั้งภายหลัง',
    );
  });

  it('preserves Thai error messages from the server as-is', () => {
    const thaiMessage = 'ราคาเปลี่ยนแปลง กรุณาตรวจสอบรายการและยืนยันยอดใหม่';
    expect(formatCheckoutErrorMessage(thaiMessage, fallback)).toBe(thaiMessage);
  });

  it('falls back gracefully for unknown English errors and non-string values', () => {
    expect(formatCheckoutErrorMessage('UNEXPECTED_INTERNAL_ERROR', fallback)).toBe(fallback);
    expect(formatCheckoutErrorMessage('', fallback)).toBe(fallback);
    expect(formatCheckoutErrorMessage(null, fallback)).toBe(fallback);
    expect(formatCheckoutErrorMessage(undefined, fallback)).toBe(fallback);
  });
});

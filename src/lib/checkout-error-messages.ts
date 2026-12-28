const THAI_CHAR_PATTERN = /[\u0E00-\u0E7F]/;

const CHECKOUT_ERROR_MAP: Record<string, string> = {
  unauthorized: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ',
  'invalid checkout request': 'ข้อมูลรายการชำระเงินไม่ถูกต้อง กรุณาตรวจสอบรายการอีกครั้ง',
  'invalid payment target': 'ข้อมูลรายการชำระเงินไม่ถูกต้อง กรุณาตรวจสอบรายการอีกครั้ง',
  'exactly one payment target is required': 'ข้อมูลรายการชำระเงินไม่ถูกต้อง กรุณาตรวจสอบรายการอีกครั้ง',
  'course id required': 'ไม่พบข้อมูลคอร์สที่ต้องการลงทะเบียน',
  'bundle id is required': 'ไม่พบข้อมูลชุดคอร์สที่ต้องการลงทะเบียน',
  'course not found': 'ไม่พบคอร์สที่ต้องการ กรุณาตรวจสอบรายการอีกครั้ง',
  course_not_available: 'คอร์สนี้ยังไม่เปิดให้ลงทะเบียนเรียนในขณะนี้',
  course_not_ready: 'คอร์สนี้ยังไม่พร้อมเปิดให้ลงทะเบียนเรียน กรุณากลับมาตรวจสอบอีกครั้งภายหลัง',
  'bundle not found': 'ไม่พบชุดคอร์สที่ต้องการ กรุณาตรวจสอบรายการอีกครั้ง',
  'bundle not available': 'ชุดคอร์สนี้ยังไม่เปิดให้ลงทะเบียนเรียนในขณะนี้',
  bundle_not_available: 'ชุดคอร์สนี้ยังไม่เปิดให้ลงทะเบียนเรียนในขณะนี้',
  bundle_not_ready: 'ชุดคอร์สนี้ยังไม่พร้อมเปิดให้ลงทะเบียนเรียน กรุณากลับมาตรวจสอบอีกครั้งภายหลัง',
  'bundle has no courses': 'ชุดคอร์สนี้ยังไม่มีคอร์สที่พร้อมเรียน',
  already_enrolled: 'คุณลงทะเบียนรายการนี้แล้ว สามารถเข้าเรียนได้จากหน้าการเรียนของฉัน',
  'already enrolled': 'คุณลงทะเบียนรายการนี้แล้ว สามารถเข้าเรียนได้จากหน้าการเรียนของฉัน',
  'already enrolled in this course': 'คุณลงทะเบียนคอร์สนี้แล้ว สามารถเข้าเรียนได้จากหน้าการเรียนของฉัน',
  'this course is free': 'คอร์สนี้เปิดให้เรียนฟรี กรุณาตรวจสอบรายการอีกครั้งเพื่อลงทะเบียนเรียนฟรี',
  'this bundle is free': 'ชุดคอร์สนี้เปิดให้เรียนฟรี กรุณาตรวจสอบรายการอีกครั้งเพื่อลงทะเบียนเรียนฟรี',
  payment_intent_expired: 'รายการนี้เลยเวลารับสลิปแล้ว อย่าโอนซ้ำ กรุณาติดต่อทีมงานพร้อมเลขอ้างอิง',
  payment_amount_invalid: 'ยอดชำระไม่ถูกต้อง กรุณาตรวจสอบรายการอีกครั้ง',
  'valid payment required': 'รายการนี้ต้องชำระเงินก่อนลงทะเบียน กรุณาตรวจสอบรายการอีกครั้ง',
  'payment required for this course': 'คอร์สนี้ต้องชำระเงินก่อนลงทะเบียน กรุณาตรวจสอบรายการอีกครั้ง',
  'payment required for this bundle': 'ชุดคอร์สนี้ต้องชำระเงินก่อนลงทะเบียน กรุณาตรวจสอบรายการอีกครั้ง',
  'failed to create checkout session': 'ไม่สามารถเริ่มหน้าชำระเงินได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง',
  'failed to create payment intent': 'ไม่สามารถสร้างรายการพร้อมเพย์ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง',
  'failed to enroll': 'ไม่สามารถลงทะเบียนได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง',
  'failed to enroll in bundle': 'ไม่สามารถลงทะเบียนชุดคอร์สได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง',
  'failed to check enrollment': 'ไม่สามารถตรวจสอบสิทธิ์การลงทะเบียนได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง',
};

export function formatCheckoutErrorMessage(rawError: unknown, fallback: string): string {
  if (typeof rawError !== 'string') return fallback;
  const trimmed = rawError.trim();
  if (!trimmed) return fallback;

  const localized = CHECKOUT_ERROR_MAP[trimmed.toLowerCase()];
  if (localized) return localized;

  if (THAI_CHAR_PATTERN.test(trimmed)) {
    return trimmed;
  }

  return fallback;
}

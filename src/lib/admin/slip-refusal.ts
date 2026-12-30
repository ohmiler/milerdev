/**
 * Why a slip did not go through, kept as one audit row per try so that the owner can find the payment.
 * The row holds a fixed label only: no slip contents, bank reference or provider text.
 */

export const SLIP_REFUSAL_PREFIX = 'slip refused; reason: ';

/** The label inside an audit row's new value, or null when the row is about something else. */
export function slipRefusalReason(newValue: string | null): string | null {
  return newValue?.startsWith(SLIP_REFUSAL_PREFIX) ? newValue.slice(SLIP_REFUSAL_PREFIX.length) : null;
}

const REASON_TEXT: Readonly<Record<string, string>> = {
  grant_failed: 'สลิปผ่านแล้ว แต่ระบบเปิดสิทธิ์เรียนไม่สำเร็จ',
  check_failed: 'ระบบขัดข้องระหว่างตรวจสลิป',
  slipok_timeout: 'SlipOK ไม่ตอบภายใน 30 วินาที สลิปอาจผ่านแล้ว',
  slipok_unreachable: 'เชื่อมต่อ SlipOK ไม่สำเร็จ สลิปอาจผ่านแล้ว',
  slipok_bad_answer: 'SlipOK ตอบกลับในรูปแบบที่อ่านไม่ได้',
  slipok_unknown_code: 'SlipOK ปฏิเสธโดยไม่บอกรหัสที่รู้จัก',
  slipok_1001: 'บัญชี SlipOK มีปัญหา: ไม่พบสาขา',
  slipok_1002: 'บัญชี SlipOK มีปัญหา: API key ไม่ถูกต้อง',
  slipok_1003: 'บัญชี SlipOK มีปัญหา: แพ็กเกจหมดอายุ',
  slipok_1004: 'บัญชี SlipOK มีปัญหา: ใช้โควตาครบแล้ว',
  slipok_1015: 'บัญชี SlipOK มีปัญหา: ยังไม่มีแพ็กเกจ',
  slipok_1007: 'อ่าน QR บนสลิปไม่ได้',
  slipok_1008: 'รูปที่ส่งมาไม่ใช่สลิปโอนเงิน',
  slipok_1009: 'ระบบธนาคารขัดข้องชั่วคราว',
  slipok_1010: 'ธนาคารยังตรวจรายการโอนไม่เสร็จ',
  slipok_1011: 'ธนาคารไม่พบรายการโอนของสลิปนี้',
  slipok_1012: 'สลิปนี้เคยส่งตรวจแล้ว ผู้ซื้ออาจโอนเงินจริง',
  slipok_1013: 'ยอดในสลิปไม่ตรงกับรายการ',
  slipok_1014: 'สลิปโอนเข้าบัญชีอื่น',
  amount_mismatch: 'ยอดในสลิปไม่ตรงกับรายการ',
  no_reference: 'SlipOK ไม่ส่งเลขอ้างอิงธนาคารที่ใช้ได้มาด้วย',
  wrong_receiver: 'สลิปโอนเข้าบัญชีอื่น',
  duplicate_reference: 'สลิปนี้ใช้กับรายการอื่นไปแล้ว',
  time_unknown_time: 'อ่านเวลาโอนจากสลิปไม่ได้',
  time_too_old: 'โอนไว้นานก่อนสร้างรายการนี้',
  time_too_late: 'โอนหลังรายการหมดเวลาไปนาน',
  time_in_future: 'เวลาโอนในสลิปอยู่ในอนาคต',
  payment_intent_expired: 'ส่งสลิปหลังสร้างรายการเกิน 24 ชั่วโมง',
  payment_status_failed: 'ส่งสลิปหลังรายการถูกปฏิเสธแล้ว',
};

/** What the owner reads for a label. */
export function describeSlipRefusal(reason: string): string {
  if (Object.hasOwn(REASON_TEXT, reason)) return REASON_TEXT[reason];
  const code = /^slipok_(\d{4})$/.exec(reason)?.[1];
  return code ? `SlipOK ปฏิเสธ (รหัส ${code})` : 'สลิปไม่ผ่านการตรวจ';
}

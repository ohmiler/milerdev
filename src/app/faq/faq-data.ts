export interface FAQItem {
  q: string;
  a: string;
  link?: {
    href: string;
    label: string;
  };
}

export interface FAQCategory {
  title: string;
  items: FAQItem[];
}

export const FAQ_CATEGORIES: FAQCategory[] = [
  {
    title: 'ทั่วไป',
    items: [
      {
        q: 'MilerDev คืออะไร?',
        a: 'MilerDev เป็นแพลตฟอร์มเรียนเขียนโปรแกรมออนไลน์ที่สอนโดยวิทยากรผู้มีประสบการณ์จริง เราเน้นสอนตั้งแต่พื้นฐานจนถึงระดับมืออาชีพ พร้อมโปรเจกต์จริงให้ฝึกทำ',
      },
      {
        q: 'ต้องมีพื้นฐานการเขียนโปรแกรมก่อนไหม?',
        a: 'ไม่จำเป็นครับ เรามีคอร์สสำหรับผู้เริ่มต้นที่ไม่มีพื้นฐานเลย และมีคอร์สขั้นสูงสำหรับผู้ที่ต้องการพัฒนาทักษะเพิ่มเติม',
        link: { href: '/courses', label: 'ดูคอร์สทั้งหมด' },
      },
      {
        q: 'สมัครสมาชิกฟรีไหม?',
        a: 'การสมัครสมาชิกฟรีครับ คุณสามารถเข้าดูเนื้อหาคอร์สและรายละเอียดต่างๆ ได้ แต่การเข้าเรียนจะต้องลงทะเบียนในแต่ละคอร์ส ซึ่งมีทั้งคอร์สฟรีและคอร์สที่มีค่าใช้จ่าย',
      },
    ],
  },
  {
    title: 'การเรียนและคอร์ส',
    items: [
      {
        q: 'เรียนได้ตลอดชีพหรือมีกำหนดเวลา?',
        a: 'เมื่อคุณลงทะเบียนแล้ว สามารถเรียนได้ตลอดชีพ ไม่มีกำหนดเวลาหมดอายุ เรียนซ้ำกี่รอบก็ได้',
      },
      {
        q: 'มีใบรับรอง (Certificate) ให้ไหม?',
        a: 'มีครับ เมื่อคุณเรียนจบคอร์สครบทุกบทเรียน ระบบจะออกใบรับรองอิเล็กทรอนิกส์ให้อัตโนมัติ สามารถดาวน์โหลดหรือแชร์ได้',
      },
      {
        q: 'สามารถเรียนบนมือถือได้ไหม?',
        a: 'ได้ครับ เว็บไซต์รองรับการใช้งานบนมือถือและแท็บเล็ต สามารถเรียนได้ทุกที่ทุกเวลา',
      },
      {
        q: 'Bundle คืออะไร?',
        a: 'Bundle คือแพ็กเกจคอร์สเรียนหลายคอร์สรวมกัน ในราคาพิเศษที่ถูกกว่าซื้อแยก เหมาะสำหรับผู้ที่ต้องการเรียนรู้หลายหัวข้อ',
      },
    ],
  },
  {
    title: 'การชำระเงิน',
    items: [
      {
        q: 'ชำระเงินได้ช่องทางไหนบ้าง?',
        a: 'รองรับ 2 ช่องทาง ได้แก่ 1) โอนเงินผ่าน PromptPay แล้วแนบสลิป ระบบตรวจสอบอัตโนมัติ 2) บัตรเครดิต/เดบิต ผ่านระบบ Stripe (รองรับ Visa, Mastercard)',
      },
      {
        q: 'ชำระเงินแล้วได้เรียนเลยไหม?',
        a: 'สำหรับการชำระผ่านบัตรเครดิต/เดบิต จะได้เรียนทันทีหลังชำระเงินสำเร็จ สำหรับการโอนเงินผ่าน PromptPay หากสลิปผ่านการตรวจสอบจะได้เรียนทันทีเช่นกัน',
      },
      {
        q: 'ขอคืนเงินได้ไหม?',
        a: 'รายละเอียดเรื่องการชำระเงินและการคืนเงินอยู่ในเงื่อนไขการใช้งาน กรุณาตรวจสอบก่อนตัดสินใจชำระเงิน',
        link: { href: '/terms#terms-payment', label: 'อ่านเงื่อนไขการชำระเงิน' },
      },
    ],
  },
  {
    title: 'บัญชีและการตั้งค่า',
    items: [
      {
        q: 'ลืมรหัสผ่านทำอย่างไร?',
        a: 'ไปที่หน้า \u0022ลืมรหัสผ่าน\u0022 แล้วกรอกอีเมลที่ใช้สมัคร ระบบจะส่งลิงก์รีเซ็ตรหัสผ่านไปทางอีเมล',
        link: { href: '/forgot-password', label: 'ไปหน้าลืมรหัสผ่าน' },
      },
      {
        q: 'เปลี่ยนอีเมลหรือรหัสผ่านได้ไหม?',
        a: 'ได้ครับ เข้าไปที่เมนู \u0022ตั้งค่า\u0022 ในแดชบอร์ดของคุณ จะสามารถเปลี่ยนรหัสผ่านได้ สำหรับการเปลี่ยนอีเมล กรุณาติดต่อทีมงาน',
        link: { href: '/contact', label: 'ติดต่อทีมเรื่องอีเมล' },
      },
      {
        q: 'ติดต่อทีมงานได้อย่างไร?',
        a: 'สามารถติดต่อผ่านอีเมล milerdev.official@gmail.com หรือผ่านหน้า \u0022ติดต่อ\u0022 บนเว็บไซต์ หรือทาง Facebook Page: MilerDev',
        link: { href: '/contact', label: 'เปิดหน้าติดต่อ' },
      },
    ],
  },
];

const HOME_FAQ_QUESTIONS = [
  'ต้องมีพื้นฐานการเขียนโปรแกรมก่อนไหม?',
  'เรียนได้ตลอดชีพหรือมีกำหนดเวลา?',
  'มีใบรับรอง (Certificate) ให้ไหม?',
  'ชำระเงินได้ช่องทางไหนบ้าง?',
  'ชำระเงินแล้วได้เรียนเลยไหม?',
] as const;

// What a visitor asks before buying a course, answered on the course page (ADR 0022).
const COURSE_FAQ_QUESTIONS = [
  'ต้องมีพื้นฐานการเขียนโปรแกรมก่อนไหม?',
  'เรียนได้ตลอดชีพหรือมีกำหนดเวลา?',
  'ชำระเงินได้ช่องทางไหนบ้าง?',
  'ชำระเงินแล้วได้เรียนเลยไหม?',
  'มีใบรับรอง (Certificate) ให้ไหม?',
  'สามารถเรียนบนมือถือได้ไหม?',
  'ขอคืนเงินได้ไหม?',
] as const;

// Other pages quote the FAQ page's own answers, so the two never disagree.
function pickFAQItems(questions: readonly string[], page: string): FAQItem[] {
  return questions.map((question) => {
    const item = FAQ_CATEGORIES
      .flatMap((category) => category.items)
      .find((candidate) => candidate.q === question);

    if (!item) {
      throw new Error(`Missing canonical ${page} FAQ item: ${question}`);
    }

    return item;
  });
}

export const HOME_FAQ_ITEMS: FAQItem[] = pickFAQItems(HOME_FAQ_QUESTIONS, 'Home');

export const COURSE_FAQ_ITEMS: FAQItem[] = pickFAQItems(COURSE_FAQ_QUESTIONS, 'course page');

// The general questions under the sale page's own "when does it end" answer (ADR 0023).
const SALE_FAQ_QUESTIONS = [
  'Bundle คืออะไร?',
  'เรียนได้ตลอดชีพหรือมีกำหนดเวลา?',
  'ต้องมีพื้นฐานการเขียนโปรแกรมก่อนไหม?',
  'ชำระเงินได้ช่องทางไหนบ้าง?',
  'ชำระเงินแล้วได้เรียนเลยไหม?',
] as const;

export const SALE_FAQ_ITEMS: FAQItem[] = pickFAQItems(SALE_FAQ_QUESTIONS, 'sale page');

/**
 * What a learner can make after each course Home knows, by slug (ADR 0028). Each claim names something the
 * course's own lessons build. A course that is not listed uses its own outcomes or description.
 */
export const HOME_COURSE_RESULTS: Readonly<Record<string, string | undefined>> = {
  // Lessons: "ทำ Responsive", "อัพโหลดเว็บไซต์ด้วย Netlify".
  'html-css-masterful': 'ทำหน้าเว็บให้สวยทั้งบนคอมและมือถือ แล้วเอาขึ้นออนไลน์ให้คนอื่นเปิดดูได้',
  // Lessons: "Create Responsive Menu", "Create Slideshow", "Create Image lightbox", "Create info modal".
  'javascript-mastery': 'ทำให้เว็บตอบสนองคนใช้ ทั้งเมนู สไลด์โชว์ รูปขยาย และหน้าต่างข้อมูล',
  // Lessons: "Blog Page", "Validate form", "ทำ Dark Mode ให้ทุกหน้า".
  'reactjs-front-end-mastery': 'ทำเว็บหลายหน้าจากชิ้นส่วนที่ใช้ซ้ำได้ มีบล็อก ฟอร์ม และ dark mode',
  'figma-to-code': 'เปลี่ยนแบบที่ออกแบบใน Figma ให้เป็นหน้าเว็บจริง',
};

/** The lesson Home's lesson picture was taken from. While it is a free lesson, Home points at it. */
export const HOME_LESSON_SCREEN = {
  lessonId: 'jt6asgezeoan92sx9rj3p42u',
  src: '/images/home/lesson-screen.webp',
  alt: 'หน้าจอบทเรียนที่จารย์โอมกำลังเขียนโครงหน้า HTML ใน VS Code',
  width: 1016,
  height: 530,
} as const;

/** The lesson Home points at first: the one in its picture, else the first free lesson. */
export function pickFeaturedLesson<T extends { id: string }>(lessons: readonly T[]): T {
  return lessons.find((lesson) => lesson.id === HOME_LESSON_SCREEN.lessonId) ?? lessons[0];
}

/** The learning page itself, shown when the lesson above is no longer among the free ones. */
export const HOME_LEARNING_PAGE_SCREEN = {
  src: '/images/home/lesson-preview.webp',
  alt: 'ตัวอย่างหน้าเรียนของ MilerDev: วิดีโอบทเรียน และรายการบทที่เปิดดูฟรีกับบทที่ล็อกไว้',
  width: 1600,
  height: 1000,
} as const;

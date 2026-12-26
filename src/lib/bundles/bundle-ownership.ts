export type BundleOwnership = {
  status: 'none' | 'partial' | 'complete';
  ownedCount: number;
  ownedCourses: Array<{ id: string; title: string; slug: string }>;
  /** Shown before paying when some courses are already owned: the bundle price does not drop for them. */
  disclosure: string | null;
};

/**
 * What a member already has of a bundle. Pure, so the server's order review and the cached product pages,
 * which learn what the member owns in the browser (ADR 0029), say the same thing.
 */
export function deriveBundleOwnership(
  courses: ReadonlyArray<{ id: string; title: string; slug: string }>,
  ownedCourseIds: ReadonlySet<string>,
  bundleFormatted: string,
): BundleOwnership {
  const ownedCourses = courses
    .filter((course) => ownedCourseIds.has(course.id))
    .map(({ id, title, slug }) => ({ id, title, slug }));
  const status = ownedCourses.length === 0
    ? 'none'
    : ownedCourses.length === courses.length
      ? 'complete'
      : 'partial';

  return {
    status,
    ownedCount: ownedCourses.length,
    ownedCourses,
    disclosure: status === 'partial'
      ? `คุณมีสิทธิ์เรียนแล้ว ${ownedCourses.length} จาก ${courses.length} คอร์ส (${ownedCourses.map((course) => course.title).join(', ')}) ราคาชุดไม่หักมูลค่าคอร์สที่มีอยู่ ยอดยังเป็น ${bundleFormatted}`
      : null,
  };
}

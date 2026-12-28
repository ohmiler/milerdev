# ADR 0028: Home keeps its shape, with drawn covers, larger headings and fewer words

- Status: Accepted (the owner chose "keep the current look, polish it" over a cyan rebrand, then approved the mockup, on 2026-12-26). Amended on 2026-12-27: the owner asked for the real covers on Home, so decision 2 is withdrawn (see Amendment). Amended on 2026-12-28 by [ADR 0030](0030-dark-brand-shell.md): the shared bars are black, and by [ADR 0031](0031-home-hero-moves.md): the hero and the closing call to action
- Date: 2026-12-26
- Decision owners: MilerDev owner and engineering
- Scope: Public Home page, plus two parts it shares with every public page: the navigation bar and the promotion bar
- Amends: ADR 0021. Its section order, title and lead, still hero, looping review row, two rows of partner logos and "no step numbers above the course cards" stand. This ADR changes how the sections look and what they repeat.
- Mockup: https://claude.ai/artifact/AkXL3LzGJnADJd6YTxurTv, page "แนวเดิม ขัดใหม่" (private to the owner)

## Context

On 2026-12-26 Home was 6,602 px tall at 1440 and 10,282 px at 390. The channel's numbers appeared twice, the promotion three times, and each section opened with a small label, a heading and a description of about the same weight. The three course covers came from different sources and looked like three different shops. The course cards listed topics, not what a learner can do afterwards. The founder's photo was a small landscape crop on a phone.

## Decision

1. **Hero.** The founder is cut out of his studio photo and stands on a plain pale-blue panel (`--portrait`), to the waist beside the text from `md` up, head and shoulders above it on a phone. The title fills the width of its column at every size (`--type-hero`). The second action opens the lesson pictured further down ("ดูบทเรียนจริงฟรี"), not the one-minute introduction.
2. **Drawn covers, on Home only (withdrawn on 2026-12-27).** The four courses share one family of flat drawings, one ground colour each (`public/images/home/covers/`). The mapping, by slug, is in `src/lib/home/course-showcase.ts`. A course that is not listed shows its uploaded cover, so publishing one needs no change here. The catalogue and course pages keep the uploaded covers.
3. **Course cards say what a learner can make**, in one sentence that names things the course's own lessons build, then the length, today's price and when it ends (`HomeCourseCard`). The order is in words ("เริ่มที่นี่", "ต่อจาก JavaScript Mastery").
4. **The bundle card** leads with what it is ("ครบทั้ง 4 คอร์สในราคาเดียว") and names only the course that has no card above. Course pages keep their own card (`CourseBundleOffer`), which shows uploaded covers.
5. **Lesson preview.** The picture is a real screen of lesson 4 of HTML CSS Masterful (`HOME_LESSON_SCREEN`), links to that lesson, and the same lesson is marked in the list. If that lesson stops being free, the section falls back to the picture of the learning page and the first free lesson.
6. **Nothing is said twice.** The channel's numbers and the rating are in the hero only. The closing card has no promotion badge and no checklist. Most sections drop the small label above the heading.
7. **Reviews** are quotes with a name and a course, without a star row (the average is in the heading). The arrows appear once the row stands still. **The sponsor** is one small card with the coupon, its terms and the commission disclosure in one line.
8. **Questions.** Home now asks why buy a course when YouTube is free, and answers the refund question directly, matching the terms: a paid digital course is not refunded. Both answers are canonical, so the FAQ, course and sale pages say the same.
9. **Headings** on Home use `text-section`, one step above `text-h2`, in bold (`SectionHeader` `size="section"`). Every other page keeps the default size.
10. **Shared bars.** The navigation links sit on the right at 16 px and the sign-up button has no icon. The promotion's name is amber text on navy instead of a badge.

## Consequences

- Home is 13% shorter at 1440 and about 21% shorter at 390 with the same sections.
- A new course on the learning path should get a sentence in `course-showcase.ts`; until then it shows its own outcomes or description.
- The result sentences are claims about the courses. When a course's workshops change, check its sentence.
- The lesson screen is a still of one lesson; retake it if that video is replaced.
- The channel's numbers were rechecked on 2026-12-26 (201K subscribers, 3,875 videos) and now read 200,000+ and 3,800+.

## Amendment, 2026-12-27: the uploaded covers are back on Home

The day after the drawn covers went live the owner asked why Home did not use the real ones, compared both on Home, and chose the real ones. The course cards and the bundle card now show the cover uploaded for each course, as every other page does, and the drawings are deleted.

- The uploaded covers carry the course's name and its technologies, so a visitor knows the course before reading the card.
- The picture a visitor clicks on Home is the one they see on the course page.
- The four covers still come from different sources, which is what the drawings were meant to solve. Making them one family is a job for the uploaded covers themselves, so it shows on every page at once.

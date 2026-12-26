# ADR 0021: Home leads with the founder on stage, the learning path, and real lessons

- Status: Accepted (the owner approved the mockup on 2026-12-01 after two changes: no step numbers above the course cards, larger partner logos in two rows). Amended the same day: the owner asked for the hero on white instead of navy, and for a sponsor section after the reviews. Amended again the same day: the owner picked option A of a hero redesign (the founder facing the camera, the channel's numbers under the actions) and rewrote its title and lead. Amended on 2026-12-26 by [ADR 0028](0028-home-polish-drawn-covers-and-fewer-words.md): the look of the hero, course cards, bundle, lesson preview, reviews and sponsor, and what the page repeats.
- Date: 2026-12-01
- Decision owners: MilerDev owner and engineering
- Scope: Public Home page only
- Supersedes: ADR 0018's hero, its studio-proof description and its section order. ADR 0012's removal of the how-you-learn section (a lesson preview returns, below).
- Keeps: ADR 0018's instructor-led direction and "nothing in the hero moves"; ADR 0012's learning-path rules, review rules and FAQ; ADR 0020's type.
- Mockup: https://claude.ai/artifact/BfuJLkohVS6755rqVL4oGD; hero redesign: https://claude.ai/artifact/LCjL5HE1mJp92FMV1D5acg, option A (both private to the owner)

## Context

A design review of Home on 2026-12-01 at 1440 and 390 found: a hero with ten competing elements and a video still with a caption card over it; five sections built from the same header template on near-identical grounds; sections that never fitted a screen; twelve real photos and eight partner logos in `public/` mostly unused; course cards dominated by truncated sales copy; and scroll fade-ins on every section.

## Decision

### Home order

1. **Hero (white).** The founder facing the camera, the way channel viewers know him, in a rounded frame on the right (`HOME_HERO_PHOTO`, the founder photo; above the text on a phone). The left holds "จารย์โอม · ช่อง YouTube MilerDev", the owner's title "เรียนเขียนโค้ด & AI กับจารย์โอม" in two lines (`text-hero`), the owner's lead, the two actions (catalogue, first free lesson), and the channel's numbers (subscribers, videos) followed by the verified rating. The hero is shorter than the window, so the partner strip shows below it. No caption on the photo and no second promotion badge: the promotion bar and the "ดูคอร์สลดราคา" label carry it. Still, as ADR 0018 requires.

   This replaced, on 2026-12-01, the founder on stage at iSchool KKU running to the window's edge: a 4:3 photo cropped to a tall frame cut the stage lettering apart, showed another institution's name more clearly than MilerDev, and was enlarged past its 1024 px on large and high-density screens. The stage photo stays beside the instructor on course pages (`FOUNDER_STAGE_PHOTO`).
2. **Partners.** "องค์กรและสถาบันที่เคยร่วมงานกับ MilerDev", the owner's own wording from the site's earlier client strip, over eight logos in two rows of four (two per row on a phone). The logos are `/clients/*.png` trimmed of their white margin into `/partners/`.
3. **Courses.** The learning path as before, cards showing up to two of the course's own `learning_outcomes` (else its description), the bundle on offer as a navy card at the end of the path, and extras only when the bundle does not already hold them.
4. **Lesson preview** (only when a course has free lessons). The starting course's first five free lessons, each a link with its length, beside a picture of the real learning page (`/images/home/lesson-preview.webp`, captured from production on 2026-12-01).
5. **Instructor (navy).** A talk, a workshop and the studio (`HOME_INSTRUCTOR_PHOTOS`), the founder's story, the channel numbers and the verified rating, links to the channel and About.
6. **Reviews** as large quotes. Amended on 2026-12-01 at the owner's request: every quotable verified review in one row that loops, never the same learner twice in a row (`orderCarouselReviews`). A quotable review is at least 40 characters and does not end as a question. The row pauses on hover, on keyboard focus and with its own button (WCAG 2.2.2), and with reduced motion it stands still and scrolls sideways. The sale page keeps three quotes picked by the rules of PR #312.
7. **Sponsor.** Added on 2026-12-01 at the owner's request: Hostinger, the owner's sponsor, as one card on white (`HomeSponsor`): the founder's sponsor photo, "สปอนเซอร์ · Hostinger", the coupon with its terms, a one-line commission disclosure, and a button to `/hostinger`. It links to the sponsor page, which holds the full disclosure, not to the affiliate link. It states no prices, like the sponsor page.
8. **Closing.** The FAQ beside the closing call to action on navy, in one section (`faq`).

On a phone, while a promotion runs, a bar at the bottom offers the lowest price today and "ดูคอร์สลดราคา" once the hero's buttons have scrolled away and until the course list is on screen (`MobileActionBar`, `quietWhileVisibleId`), so the first screen never shows the same button twice.

### Motion

Home no longer fades sections in on scroll (`HomeAnimations` and `data-reveal` are not used on Home). Hover states stay.

## Consequences

- The lesson picture is a still: when the learning page's design changes, retake it.
- Outcomes on the cards depend on the "สิ่งที่ผู้เรียนจะได้" field in admin; a course without them shows its description as before.
- The partner strip claims a working relationship with each organisation; remove a logo if that stops being true.
- `HomeAnimations.tsx` is now unused; deleting it is left to the owner.
- The founder photo is 1024 px wide, so the hero photo is slightly enlarged on high-density screens; replace it with a larger original of the same shot when one exists.
- The hero and the instructor section both show the channel's numbers.

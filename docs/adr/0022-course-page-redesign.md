# ADR 0022: The course page on white, with chapters, projects, answers and the path ahead

- Status: Accepted (the owner edited the mockup on 2026-12-01 and asked for it to be built).
- Date: 2026-12-01
- Decision owners: MilerDev owner and engineering
- Scope: The public course page, `/courses/[slug]`
- Amended: 2026-12-28. The opening is black (ADR 0030 and "Page Patterns" in [the design guide](../design/system.md#6-page-patterns)); the owner chose it from two drawn options. The order and content below stay as they are.
- Keeps: ADR 0005's decision journey and its rule that an empty admin field is left out rather than filled in; ADR 0020's type; ADR 0021's white ground and navy for emphasis.
- Mockup: https://claude.ai/artifact/RVfwDDGhrtB7zdMWMZMrA9 (private to the owner)

## Context

The course page carried a gradient hero with a truncated description, a small purchase card, three tabs and long rich text. It showed the free preview count but not what a visitor gets from the course, the projects they build, the questions people ask before paying, or where the course leads. The owner reviewed a mockup built from HTML CSS Masterful's real lessons, reviews and prices, and removed three parts before approving it: the "step 1 of 3" label in the hero, a separate "watch the first five lessons free" section, and a bar of time per chapter. They also made every section below the first one full width.

## Decision

### Order

1. **Hero** (black since 2026-12-28), beside the purchase card from `lg`: breadcrumbs (hidden on a phone), the title, the lead (`summary`, else the description excerpt, as ADR 0005 says), up to four facts in a grid (lessons, length, free previews, verified rating), and who teaches. "N บทแรก" is said only when the free previews are the course's first lessons.
2. **Purchase card**, sticky beside the hero and the first section only: the cover with the preview video, the price with the regular price struck and the discount, the time left in the promotion, the buy button, "ดูบทเรียนแรกฟรี" (now shown even when there is a preview video), how to pay, what the course includes, and a line offering the bundle that holds the course. On a phone the cover leads the page and the card follows the facts; the card's frame uses `display: contents` below `lg` so one cover serves both layouts and keeps its view-transition name.
3. **Table of contents**: plain in-page links with counts. It no longer sticks to the top, because the sections below are full width and the purchase card stops beside the first one.
4. **What you will learn**: the admin's `learning_outcomes` as tiles; "Title: detail" shows the title in bold. Who the course suits and what to know first are bordered light tiles (navy until 2026-12-28). Without any of these the course description stands here, as before.
5. **Projects** (full width from here on): every section an admin titles "Workshop …" becomes a project card with its lesson count, length and lesson titles.
6. **Curriculum**: sections become chapters in an accordion, the first open, each with its lesson count and length; a long chapter shows its first eight lessons. A course without sections keeps the flat list. Lesson lengths read as clocks (1:09).
7. **Instructor**: the instructor assigned in admin; a course with none shows the founder, who teaches every course today, with the same words, photo and channel numbers as Home and About.
8. **Reviews**: the score and distribution in a column beside the reviews, which read as quotes.
9. **Questions before buying**: seven questions with the FAQ page's own answers (`COURSE_FAQ_ITEMS`), the first open.
10. **What comes next** (muted, full bleed): the learning path with this course marked, titled with the next step, then the bundle on offer (ADR 0021's navy card). Left out when the course is on no path and in no bundle on sale.

On a phone a bar at the bottom shows the price, the regular price struck, the discount and its end date, and the buy action, until the purchase card is on screen. It now hides from `lg`, where the card sits beside the content.

The closing "พร้อมเริ่มเรียนแล้วหรือยัง?" panel is removed: the owner's mockup ends with the path and the bundle.

## Consequences

- What the page shows depends on admin data. In production on 2026-12-01 no course has sections or learning outcomes, so the chapters, projects and outcome tiles appear only once an admin adds them; until then the page shows the flat lesson list and the description.
- The page reads every published course with its lesson count and length, and the published bundles, on each render (revalidated hourly). A failed read of either is logged and leaves that part out.
- `MobileActionBar` takes an optional regular price, and `EnrollButton` an optional size.

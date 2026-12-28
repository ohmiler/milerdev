# ADR 0018: Home leads with the instructor and shows courses second

- Status: Accepted (the owner chose direction A on 2026-11-30). Amended on 2026-12-28 by [ADR 0031](0031-home-hero-moves.md): the hero moves
- Date: 2026-11-30
- Decision owners: MilerDev product and engineering
- Scope: Public Home page only
- Supersedes: in ADR 0012, "Home order" items 1, 2, 4 and 5 (the hero, the how-you-learn section, and the order of studio proof and reviews). All of ADR 0014 (the two-line title and the looping editor). The ADR 0001 hero headline on Home.
- Keeps: ADR 0012's courses section, reviews rules, FAQ, final CTA, typography scale and data rules. ADR 0002's spacing foundation. ADR 0015's continue bar and visitor prompts.

## Context

The owner asked for a redesign of the sales pages on 2026-11-30. A review of Home at 1440px and 390px found:

- **The hero could belong to any coding school.** The headline and the code editor said nothing only MilerDev can say.
- **The real advantage was in the fourth section.** The founder and a YouTube channel with over 190,000 subscribers and 3,700 videos sat below the fold.
- **Courses and prices were far down.** A visitor scrolled about 1,900px on desktop, and further on a phone, because the editor and the how-you-learn section came first.

The owner compared three mockups (instructor-led, developer dark, roadmap-first) and chose the instructor-led one. Asked about the editor from ADR 0014 and the how-you-learn section from ADR 0012, the owner chose to remove both from Home.

## Decision

### Home order

1. **Hero: ใครสอน และทำไมต้องเชื่อ?**
   - An eyebrow that names the founder and the channel.
   - The title "เรียนเขียนโปรแกรม กับคนที่สอนมาแล้วกว่า 3,700 คลิป". The number comes from `FOUNDER.channelStats`, so Home and About never disagree.
   - The same two CTAs and three facts as before (`HomeHeroActions`).
   - The channel's subscriber and video counts.
   - The founder's photo with a name and role caption. Nothing in the hero moves.
2. **Courses.** Unchanged from ADR 0012, now the second section.
3. **Reviews.** Unchanged rules; left out when there are none.
4. **Studio proof.** Unchanged.
5. **FAQ** and 6. **Final CTA.** Unchanged.

The how-you-learn section is removed from Home. Its certificate claim stays in the hero facts.

### Title

- Each phrase is an inline block, so Thai never breaks mid-phrase.
- The title takes three lines on a phone and on desktop. `--type-display` is unchanged.
- The hero grid is `minmax(0,1.2fr) minmax(0,1fr)` from `lg`.

## Consequences

- At 1440 × 900 the hero ends at about 766px and the courses heading shows on the first screen. At 390px the courses start at about 1,100px.
- Home no longer shows the learning workspace. Course pages and free preview lessons still do.
- **Removed on 2026-11-30 with the owner's approval:** `src/components/home/HomeCodeEditor.tsx`, `src/lib/home/hero-editor.ts`, `src/lib/home/typed-code.ts` and their tests, and the how-you-learn screenshots in `public/images/home/`.
- **Unused after this change, kept in the repository until the owner decides:**
  - `hasPublishedLessonQuiz` in `src/lib/home/proof.ts`.
- The founder appears twice: in the hero and in the studio-proof instructor card.
- **Contracts updated with this ADR:**
  - `e2e/homepage.spec.ts` pins the new order, the title, the founder photo and a hero with no buttons. The two editor tests are removed with the editor.
  - `tests/design/home-spacing-contract.test.ts` no longer expects the `how` section.

## Verification

- Inspect 390px and 1440px renders.
- The hero must fit in a 1440 × 900 viewport, and both hero CTAs must be on the first 390 × 844 screen.
- Run axe on `/` (Required E2E) and the Home unit and component tests.

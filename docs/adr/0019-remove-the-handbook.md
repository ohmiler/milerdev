# ADR 0019: Remove the handbook

- Status: Accepted (the owner asked for the handbook to be removed on 2026-12-01)
- Date: 2026-12-01
- Decision owners: MilerDev owner and engineering
- Scope: The public `/handbook` section and the MDX tooling that only it used
- Supersedes: ADR 0016 in full

## Context

ADR 0016 added "คู่มือ Dev ยุค AI", a free MDN-like handbook at `/handbook` with 11 chapters, linked from the main navigation and the footer and listed in the sitemap. On 2026-12-01 the owner asked for the handbook to be removed from the site.

## Decision

1. **The section is removed.** `src/app/handbook`, `src/components/handbook`, `src/lib/handbook`, the 11 chapters in `src/content/handbook` and their tests are deleted. Git history keeps them if the handbook ever returns.
2. **Old links land on Home.** `/handbook` and `/handbook/:path*` redirect permanently to `/`, the same treatment as the retired blog, so links in videos, posts and bookmarks still reach the site.
3. **Navigation, footer and sitemap drop it.** The "คู่มือ Dev ยุค AI" entries leave `PUBLIC_NAVIGATION` and the footer's quick links, and the sitemap no longer lists handbook URLs.
4. **The MDX tooling goes with it.** The handbook was the only MDX content, so `mdx-components.tsx`, the `@next/mdx` wrapper in `next.config.ts`, and the `@next/mdx`, `@mdx-js/loader`, `@mdx-js/react`, `remark-gfm` and `@types/mdx` packages are removed.
5. **The accessibility check follows the pages.** The required axe E2E stops visiting the handbook URLs because they no longer exist; every remaining page is still checked.

## Consequences

- The site no longer has a free reading path for visitors who are not ready to buy. The free preview lessons remain the free way in.
- Search engines drop the handbook pages over time; the redirects avoid broken links in the meantime.
- Bringing a handbook back means restoring these files from history and re-adding MDX, or choosing a new format.

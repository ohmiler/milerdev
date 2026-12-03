# ADR 0025: Lean System Refactor for MilerDev Storefront, Admin, and Schema

- Status: Accepted
- Date: 2026-12-03
- Decision owners: MilerDev owner and engineering
- Scope: Admin navigation and workflows, public/learner feature surface, certificate architecture, unused dependencies, and zero-downtime database schema contraction (PRs `#361`–`#370`, followed by polish PRs `#371`–`#374`).
- Amends: Admin operations navigation surface in ADR 0007 and supersedes per-course certificate theming, lesson practice quizzes, `/stack`, and `/admin/media`.

## Context

MilerDev exists primarily to sell Thai-language programming courses and bundles, deliver lessons cleanly, and issue verifiable certificates. Over multiple iterations the codebase accumulated operational menus, secondary features, dead dependencies, and unused database tables/columns that increased maintenance cost without helping learners or the solo operator:

1. The admin sidebar grew to 13 top-level menus, splitting single operator tasks (such as checking PromptPay slips vs. payment records, or inspecting a learner's payments, enrollments, and certificates) across separate pages.
2. Secondary features — Lesson Quizzes (`lesson_quiz_questions`, `lesson_quiz_attempts`), the Three.js `/stack` showcase, the standalone `/admin/media` library, and per-course certificate theming with `/api/image-proxy` — added thousands of lines of code, heavy third-party packages (`three`, `cmdk`, `@floating-ui/dom`), and extra SSRF/upload attack surface while providing negligible value to course sales or learning.
3. Retired features left behind 5 unused tables (`settings`, `affiliate_banners`, `media`, `lesson_quiz_attempts`, `lesson_quiz_questions`) and 7 deprecated columns across `courses`, `certificates`, and `payments`.

## Decision

MilerDev adopts a **Lean Course-Shop System Architecture** executed across two zero-downtime waves (`#361`–`#370`):

1. **7-Menu Admin Consolidation (`#361`, `#362`):**
   - Consolidate the admin sidebar from 13 items to **7 core items**: Overview (`/admin`), Courses (`/admin/courses`), Bundles (`/admin/bundles`), Payments (`/admin/payments`, including the unified `รอตรวจสลิป` PromptPay reconciliation tab), Learners (`/admin/users`, with inline slip links and certificate revoke/restore controls on `/admin/users/[id]`), Reviews (`/admin/reviews`), and Reports (`/admin/reports`, simplified to 2 tabs with a direct link to `/admin/audit-logs`).
   - Replace legacy standalone routes (`/admin/reconciliation`, `/admin/enrollments`, `/admin/certificates`, `/admin/tags`) with authenticated server redirects so old bookmarks keep working safely.
   - Replace combobox tag management (`cmdk`) with inline chip creation/deletion directly inside the course edit form, collapse optional course authoring fields into an accordion, and add a zero-dependency printable receipt (`window.print()` + print CSS) on `/dashboard/payments/[paymentId]`.
2. **Feature & Dependency Pruning (`#363`, `#364`, `#365`, `#366`):**
   - Remove the Lesson Quiz subsystem, the `/stack` showcase (permanently redirected to `/about` in `#372`), `/admin/media` + `/api/admin/media/**`, and `/api/image-proxy`.
   - Standardize every course certificate onto a single MilerDev brand artifact (Deep Obsidian Navy `#0b1526`, Brand Blue `#0062cc`, Cyan `#00abff`) aligned with [ADR 0024](0024-design-system-v2.md).
   - Uninstall `three`, `@types/three`, `cmdk`, and `@floating-ui/dom`.
3. **Zero-Downtime Database Contraction (`#367`, `#368`, `#369`, `#370`):**
   - **Expand/Stop-Reading Deploy First:** Stop writing to `media` (`#365`), remove unused API prefixes from `.github/CODEOWNERS` (`#368`), drop the 5 completely unreferenced tables via forward-only migration `drizzle/0028_right_human_robot.sql` (`#367`, closing `#293`), and introduce explicit active column projections (`src/lib/db/projections.ts`) + contract test (`tests/lib/db/no-dropped-column-reads.test.ts`) across all 16 remaining query sites on `courses`, `certificates`, and `payments` (`#369`).
   - **Contract Deploy Second:** Once `#369` was verified live on production, drop the 7 deprecated columns (`courses.certificate_color`, `courses.certificate_header_image`, `courses.certificate_badge`, `certificates.certificate_theme`, `certificates.certificate_header_image`, `payments.coupon_id`, `payments.attributed_exposure_id`) and `idx_payments_coupon_id` via forward-only migration `drizzle/0029_striped_imperial_guard.sql` (`#370`).

## Consequences

- Net removal of 5,000+ lines of application code, 4 third-party packages, 5 dead tables (leaving 19 active tables), 7 orphan columns, and 1 unused index — with zero downtime across all rolling Railway deploys.
- Every admin support case (payment verification, slip lookup, enrollment grant/revocation, certificate revocation/restoration) now resolves within 1–2 screens without losing server-side authorization, transactional integrity, or audit logging.
- Explicit column projections in `src/lib/db/projections.ts` establish a repeatable zero-downtime contract pattern for future schema contractions under Drizzle ORM.

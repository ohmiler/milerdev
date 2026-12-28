# ADR 0024: MilerDev Design System v2 (Crisp Precision Studio)

- Amended on 2026-12-28 by [ADR 0030](0030-dark-brand-shell.md), which changes the dark tier to the brand black
- Status: Accepted
- Date: 2026-12-02
- Decision owners: MilerDev owner and engineering
- Scope: All user-facing surfaces (public storefront, learning workspace, learner account, auth, and certificate verification); `/admin` inherits all semantic color, typography, and radius tokens from `src/app/globals.css` with minimal layout rules in `src/app/admin/admin-theme.css` (ADR 0007, ADR 0025).
- Amends: Visual palette and display font choices in ADR 0003 and ADR 0020 while keeping all WCAG AA/AAA accessibility invariants, Thai-first task language, and Home information architecture (ADR 0021) intact.

## Context

After completing layout and UX polish across Home, Courses, Course Detail, Bundles, Learning Workspace, and Dashboard, a structural design-system audit identified six sources of visual inconsistency:

1. Binding `--primary` directly to bright MilerDev cyan (`#00abff`) forced dark `#061923` text on every primary CTA to meet WCAG AA contrast, making purchase and conversion buttons feel bright and flat rather than authoritative.
2. Page backgrounds drifted across 8 competing tones (`#f7f9fb`, `#f7fbfe` via `--academy-canvas`, and ad-hoc `bg-muted/20..50` opacity steps), leaving white cards with minimal luminance separation from the page canvas.
3. Three generations of CSS variables coexisted in `src/app/globals.css`.
4. `Prompt` display headings looked wide and rounded at large sizes compared to the crisp `IBM Plex Sans Thai` body text.
5. Multiplying `--radius: 0.75rem` by `1.4 / 1.8 / 2.2` inflated `rounded-2xl` cards to `21.6px` and `rounded-3xl` panels to `26.4px`, while `.container` (`79rem`) differed from `max-w-7xl` (`80rem`) across routes.
6. Multi-hue full-bleed gradients on `CourseArtwork` made catalog grids look like unrelated posters instead of a unified studio collection.

## Decision

MilerDev adopts **Design System v2 ("Crisp Precision Studio")**, documented canonically in [docs/design/system.md](../design/system.md):

1. **Authoritative Primary Blue + Cyan Brand Accent:** `--primary` moves to Deep Brand Blue (`#0062cc`, hover `#0050a8`) paired with white text (`5.80:1` / `7.85:1`), harmonized with `--link: #005cc5` and soft `--secondary: #eff6ff` / `#0055b8`. Exact MilerDev cyan (`#00abff`) remains `--color-accent` for glows, progress rails, and dark-navy highlights (`--link-inverse: #38bdf8`).
2. **Clean 3-Tier Light Surface Ladder + Deep Obsidian Navy:** Pure white canvas (`#ffffff`), single cool slate alternating band (`#f6f8fb`), crisp elevated white cards (`#ffffff` + `#e2e8f0` hairline borders + multi-layer micro-shadows), and Deep Obsidian Navy (`#0b1526` / `#13223b`) for dark editorial sections.
3. **Display Typography Upgrade:** Replace `Prompt` with `Anuphan` (`500`, `600`, `700`) for headings while keeping `IBM Plex Sans Thai` for body copy (ADR 0020) and `JetBrains Mono` for code.
4. **Precision Geometry & Unified Rail:** Tighten Tailwind radius tokens (`sm=6px`, `md=8px`, `lg=10px`, `xl=12px`, `2xl=16px`, `3xl=20px`) and align `.container` to the exact `max-w-7xl` (`80rem` / `1216px` inner desktop rail) across breakpoints.
5. **Restrained Studio Artwork:** Every generated `CourseArtwork` cover uses the shared Deep Obsidian Navy (`#0b1526`) studio base with restrained topic-colored glow, pill, and accent rule.
6. **Contract Enforcement:** All WCAG AA/AAA contrast guarantees stay equally strict or stricter in `tests/design/brand-color-contract.test.ts`, supplemented by surface/token drift contracts.

## Consequences

- Every non-admin page shares one cohesive color grammar, crisp surface ladder, unified container alignment, and sharp Thai editorial display typography.
- The sale OpenGraph image (`src/lib/sale/share-image.ts`) inherits the new tokens automatically from `src/app/globals.css`.
- `/admin` stays safely isolated in `admin-theme.css` with zero operational risk.

# MilerDev Design System v2

Canonical visual specification for all non-admin MilerDev surfaces (public storefront, learning workspace, learner account, authentication, and public certificate verification). Admin operations retain their dedicated palette under `src/app/admin/admin-theme.css` (ADR 0007).

See [ADR 0024](../adr/0024-design-system-v2.md) for rationale and decisions.

---

## 1. Color System (60-30-10)

All non-admin `.tsx` files must use semantic Tailwind tokens defined in `src/app/globals.css`. Raw hex literals are prohibited outside the allowlist in `tests/design/no-raw-colors-contract.test.ts`.

### Brand & Interactive Actions
| Role | Token | Light Value | Contrast / Usage |
| --- | --- | --- | --- |
| Primary CTA | `--primary` / `--primary-foreground` | `#0062cc` / `#ffffff` | **5.80:1** — Sole conversion CTA fill (`ดูคอร์สทั้งหมด`, `ซื้อคอร์สนี้`, `ซื้อชุดคอร์ส`) |
| Primary Hover / Pressed | `--color-primary-hover` / `--color-primary-pressed` | `#0050a8` / `#004088` | **7.85:1** / **10.1:1** with white text |
| Brand Accent | `--accent` (`--color-accent`) | `#00abff` | Exact MilerDev cyan reserved for radial glows, progress rails, and dark-navy highlights (never white text on `#00abff`) |
| Interactive Link | `--link` | `#005cc5` | **6.39:1** on `#ffffff`, **6.00:1** on `#f6f8fb` — Inline links, eyebrows, step labels |
| Inverse Link | `--link-inverse` | `#38bdf8` | **9.45:1** on `#0b1526` — Links, checkmarks, and accent metadata on Navy surfaces |
| Secondary Tint | `--secondary` / `--secondary-foreground` | `#eff6ff` / `#0055b8` | **6.65:1** — Secondary buttons, soft pills, selected nav items |

### Neutral Surface Ladder (3 Light Tiers + 1 Deep Editorial Dark)
| Tier | Token | Value | Usage |
| --- | --- | --- | --- |
| Surface 0 (Canvas) | `--background` | `#ffffff` | Primary page canvas across every public and learner route |
| Surface 1 (Subtle Band) | `--muted` | `#f6f8fb` | Alternating section bands, quiet callout wells, subtle strips (avoid ad-hoc `bg-muted/20..50` opacity drift) |
| Surface 2 (Elevated Card) | `--card` + `--border` | `#ffffff` + `#e2e8f0` | Cards, dialogs, sticky panels paired with hairline border and multi-layer shadow |
| Surface Inverse (Dark Editorial) | `--navy` / `--navy-raised` | `#0b1526` / `#13223b` | Studio proof, bundle showcase, closing CTA, and `CourseArtwork` studio base |

### Ink & Semantic Status
| Role | Foreground Token | Soft Surface Token | Contrast |
| --- | --- | --- | --- |
| Primary Ink | `--foreground` (`#0f172a`) | `--background` (`#ffffff`) | **17.85:1** |
| Secondary Ink | `--muted-foreground` (`#475569`) | `--background` / `--muted` | **7.58:1** / **7.12:1** |
| Success | `--success` (`#047857`) | `--success-muted` (`#ecfdf5`) | **5.29:1** |
| Warning | `--warning` (`#92400e`) | `--warning-muted` (`#fffbeb`) | **6.86:1** |
| Destructive | `--destructive` (`#be123c`) | `--destructive-muted` (`#fff1f2`) | **6.15:1** (white on fill) / **5.66:1** (on tint) |
| Info | `--info` (`#0369a1`) | `--info-muted` (`#f0f9ff`) | **5.66:1** |
| Discount / Promo | `--discount` (`#c2410c`) | `--discount-foreground` (`#ffffff`) | **5.18:1** |

---

## 2. Typography

Loaded via `next/font/google` in `src/app/layout.tsx`:
- **Display / Headings (`--font-display` / `font-heading`):** `Anuphan` (`500`, `600`, `700`) falling back to `Inter`
- **Body (`--font-body` / `font-sans`):** `IBM Plex Sans Thai` (`400`, `500`, `600`, `700`) falling back to `Inter`
- **Code & Identifiers (`--font-code` / `font-mono`):** `JetBrains Mono` (`400`, `500`, on-demand)

### Type Scale Utilities
- `text-hero` (`clamp(2.5rem, 1.25rem + 3.4vw, 4.25rem)`, line-height `1.22`) — Home hero `h1` only
- `text-display` (`clamp(2.25rem, 1.35rem + 2.6vw, 3.5rem)`, line-height `1.22`) — Campaign landing hero
- `text-h1` (`clamp(2.125rem, 1.55rem + 1.8vw, 3rem)`, line-height `1.22`, weight `font-semibold`) — Page titles
- `text-h2` (`clamp(1.75rem, 1.25rem + 1.5vw, 2.5rem)`, line-height `1.3`, weight `font-semibold`) — Section headings via `SectionHeader`
- `text-h3` (`1.25rem`, line-height `1.3`, weight `font-semibold`) — Card & group titles
- `text-lead` (`1.125rem`, line-height `1.75`) — Lead introductions
- `text-body` (`1rem`, line-height `1.75`) — Running Thai prose
- `text-caption` (`0.8125rem` / `13px`, line-height `1.5`) — **Strict minimum readable text floor** on non-admin pages (no `text-xs`)

---

## 3. Geometry, Layout & Elevation (Crisp Precision Studio)

### Container Rail
- Single outer width across all public pages: `80rem` (`1280px` / `max-w-7xl`) with responsive horizontal gutters (`1rem` mobile, `1.5rem` tablet, `2rem` desktop -> `1216px` inner rail).
- Both `.container` and `mx-auto max-w-7xl px-4 sm:px-6 lg:px-8` resolve to identical alignment at every breakpoint.

### Radius Scale
- `rounded-md` (`8px`): compact inputs, inline code, tight controls
- `rounded-lg` (`10px`): secondary buttons, form controls, small thumbnails
- `rounded-xl` (`12px`): primary buttons, callout wells, inner tiles
- `rounded-2xl` (`16px`): cards, editorial blocks, video frames, dark panels
- `rounded-full` / `rounded-4xl`: pill badges and avatars
- Avoid ad-hoc `rounded-[1.75rem]` or oversized `rounded-3xl` except deliberate portrait frames where needed.

### Elevation
- `shadow-[var(--shadow-sm)]`: Resting cards and clean UI panels
- `shadow-[var(--shadow-md)]`: Interactive hover lift on compact rows
- `shadow-[var(--academy-shadow-card)]`: Sticky purchase cards, hero photos, featured navy panels
- `shadow-[var(--academy-shadow-card-hover)]`: Interactive hover elevation on primary cards (`CourseCard`, `BundleCard`)

---

## 4. Visual Restraint Rules

1. **One primary blue per viewport:** Reserve `bg-primary` (`#0062cc`) for the page's primary conversion or learning action. Secondary navbar actions (`สมัครสมาชิก`) use high-contrast ink (`bg-foreground text-background`).
2. **Restrained Studio Course Artwork:** Courses without custom thumbnails share the same Deep Obsidian Navy (`#0b1526`) studio base with a restrained topic glow, pill, and accent rule (AI violet, React/Next sky, JS/TS amber, Git emerald, Web rose, Core cyan).
3. **Contract Enforcement:** Every token invariant is checked automatically under `tests/design/` (`brand-color-contract`, `no-raw-colors-contract`, `min-text-size-contract`, `public-type-scale-contract`, `home-spacing-contract`, and `design-system-v2-contract`).

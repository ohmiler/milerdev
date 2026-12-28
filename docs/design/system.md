# MilerDev Design System v2

Canonical visual specification for MilerDev across all non-admin surfaces (public storefront, learning workspace, learner account, authentication, and public certificate verification) and the shared semantic foundation inherited by `/admin` operations.

See [ADR 0024](../adr/0024-design-system-v2.md), [ADR 0007](../adr/0007-brand-aligned-admin-operations-ui.md), and [ADR 0025](../adr/0025-lean-system-refactor.md) for rationale and architectural decisions.

---

## 1. Color System (60-30-10)

All `.tsx` surfaces must use semantic Tailwind tokens defined in `src/app/globals.css`. Raw hex literals are prohibited outside the explicit allowlist in `tests/design/no-raw-colors-contract.test.ts` (and `/admin` routes/components are guarded against raw hex, `rgba()`, gradients, and inline presentation styles in `tests/components/admin-operations-ui.test.tsx`).

### Brand & Interactive Actions
| Role | Token | Light Value | Contrast / Usage |
| --- | --- | --- | --- |
| Primary CTA | `--primary` / `--primary-foreground` | `#0062cc` / `#ffffff` | **5.80:1** — Sole conversion CTA fill (`ดูคอร์สทั้งหมด`, `ซื้อคอร์สนี้`, `ซื้อชุดคอร์ส`) |
| Primary Hover / Pressed | `--color-primary-hover` / `--color-primary-pressed` | `#0050a8` / `#004088` | **7.85:1** / **10.1:1** with white text |
| Brand Accent | `--accent` (`--color-accent`) | `#00abff` | Exact MilerDev cyan reserved for radial glows, progress rails, and highlights on dark surfaces (never white text on `#00abff`) |
| Wordmark Cyan | `--brand-cyan` | `#00abff` | "DE>" in `Wordmark` and the rule under the current navigation link; the same value in both themes |
| Interactive Link | `--link` | `#005cc5` | **6.39:1** on `#ffffff`, **6.00:1** on `#f6f8fb` — Inline links, eyebrows, step labels |
| Inverse Link | `--link-inverse` | `#38bdf8` | **9.41:1** on `#05070b` — Links, checkmarks, and accent metadata on dark surfaces |
| Secondary Tint | `--secondary` / `--secondary-foreground` | `#eff6ff` / `#0055b8` | **6.65:1** — Secondary buttons, soft pills, selected nav items |

### Neutral Surface Ladder (3 Light Tiers + 1 Deep Editorial Dark)
| Tier | Token | Value | Usage |
| --- | --- | --- | --- |
| Surface 0 (Canvas) | `--background` | `#ffffff` | Primary page canvas across every public and learner route |
| Surface 1 (Subtle Band) | `--muted` | `#f6f8fb` | Alternating section bands, quiet callout wells, `/admin` shell canvas, subtle strips (avoid ad-hoc `bg-muted/20..50` opacity drift outside primitives) |
| Surface 2 (Elevated Card) | `--card` + `--border` | `#ffffff` + `#e2e8f0` | Cards, dialogs, sticky panels paired with hairline border and multi-layer shadow |
| Surface Inverse (Dark Editorial) | `--navy` / `--navy-raised` | `#05070b` / `#10161f` | Promotion bar, navigation, footer, studio proof, bundle showcase, closing CTA, and `CourseArtwork` studio base (ADR 0030) |

### Semantic Dark Surface Tokens
The tokens keep the name `navy` from before ADR 0030; the value is the brand banner's black. Dark surfaces (`bg-navy` / `bg-navy-raised`) pair with dedicated semantic tokens so pages never scatter raw `text-white` or `bg-white/*` utilities:
- `--navy-foreground`: Primary high-contrast ink on `--navy` (`#ffffff`, `20.16:1`)
- `--navy-muted-foreground`: Secondary readable ink on `--navy` (`#cbd5e1`, `13.58:1`)
- `--navy-border`: Restrained hairline border on dark panels, cards and bars
- `--link-inverse`: Accent links, icons, and highlights on dark surfaces (`#38bdf8`, `9.41:1`)
- `--promo-inverse`: The running promotion's name in the promotion bar (`#ffc24a`, `12.54:1`)

### Main Action on Black (ADR 0031)
- `Button variant="brand"`: `--brand-cyan` (`#00abff`) with `--brand-ink` (`#00121f`), **7.47:1**. Only on dark surfaces; on white the main action stays `--primary`.

### Moving Scenes (ADR 0031)
- `MotionScene` (`src/components/home/scene/`) holds the light, waves and pause button of the Home hero and closing band. Its markup is finished without script, and it rests off screen, when paused and with reduced motion. Do not animate other sections.

### Brand Bars & Wordmark (ADR 0030)
- `PublicNavigationBar` and `Footer` are `bg-navy` with `data-theme="dark"`, which re-binds the shared tokens for everything inside them. Portalled menus stay light.
- `Wordmark` (`src/components/brand/Wordmark.tsx`) is the only brand mark in the app's own screens. Set its height; put it in ink on light surfaces and white on dark ones. The round PNG icon is for the favicon, certificates, emails and structured data.

### Home Accents
- `--star` (`#f5a300`): the star beside a written rating; decorative, never text

### Ink & Semantic Status
| Role | Foreground Token | Soft Surface Token | Contrast |
| --- | --- | --- | --- |
| Primary Ink | `--foreground` (`#0f172a`) | `--background` (`#ffffff`) | **17.85:1** |
| Secondary Ink | `--muted-foreground` (`#475569`) | `--background` / `--muted` | **7.58:1** / **7.12:1** |
| Success | `--success` (`#047857`) | `--success-muted` (`#ecfdf5`) | **5.29:1** |
| Warning | `--warning` (`#92400e`) | `--warning-muted` (`#fffbeb`) | **6.86:1** |
| Destructive | `--destructive` (`#be123c`) / `--destructive-foreground` | `--destructive-muted` (`#fff1f2`) | **6.15:1** (on fill) / **5.66:1** (on tint) |
| Info | `--info` (`#0369a1`) | `--info-muted` (`#f0f9ff`) | **5.66:1** |
| Discount / Promo | `--discount` (`#c2410c`) | `--discount-foreground` (`#ffffff`) | **5.18:1** |

---

## 2. Typography

Loaded via `next/font/google` in `src/app/layout.tsx` with three targeted font families and no redundant preloads:
- **Display / Headings (`--font-display` / `font-heading`):** `Anuphan` (`500`, `600`, `700`; `thai`, `latin`) falling back to `sans-serif`
- **Body (`--font-body` / `font-sans`):** `IBM Plex Sans Thai` (`400`, `500`, `600`, `700`; `thai`, `latin`) falling back to `sans-serif`
- **Code & Identifiers (`--font-code` / `font-mono`):** `JetBrains Mono` (`400`, `500`, `preload: false`, loaded on demand)

### Type Scale Utilities (`@theme inline`)
- `text-hero` (`--type-hero`: `clamp(2.5rem, 12.8vw, 3.75rem)`, from `48rem` `clamp(3.375rem, 7.36vw, 6.625rem)`, line-height `1.06`) — the Home slogan only, in Montserrat; Latin letters, never Thai
- `text-display` (`--text-display`: `clamp(2.25rem, 1.35rem + 2.6vw, 3.5rem)`, line-height `1.22`) — Campaign landing hero
- `text-h1` (`--text-h1`: `clamp(2.125rem, 1.55rem + 1.8vw, 3rem)`, line-height `1.22`, weight `font-semibold`) — Page titles
- `text-section` (`--type-section`: `clamp(1.75rem, 1.15rem + 2.1vw, 3rem)`, line-height `1.3`, weight `font-bold`) — Home section headings via `SectionHeader` `size="section"` ([ADR 0028](../adr/0028-home-polish-drawn-covers-and-fewer-words.md))
- `text-h2` (`--text-h2`: `clamp(1.75rem, 1.25rem + 1.5vw, 2.5rem)`, line-height `1.3`, weight `font-semibold`) — Section headings via `SectionHeader`
- `text-h3` (`--text-h3`: `1.25rem`, line-height `1.3`, weight `font-semibold`) — Card & group titles
- `text-lead` (`--text-lead`: `1.125rem`, line-height `1.75`) — Lead introductions
- `text-body` (`--text-body`: `1rem`, line-height `1.75`) — Running Thai prose (`--type-body` / `--leading-thai`)
- `text-caption` (`--text-caption`: `0.8125rem` / `13px`, line-height `1.5`) — **Strict minimum readable text floor** on non-admin pages (no `text-xs`)

---

## 3. Geometry, Controls, Stacking & Elevation (Crisp Precision Studio)

### Container Rail
- Single outer width across all public pages: `80rem` (`1280px` / `max-w-7xl`) with responsive horizontal gutters (`1rem` mobile, `1.5rem` tablet, `2rem` desktop -> `1216px` inner rail).
- Both `.container` and `mx-auto max-w-7xl px-4 sm:px-6 lg:px-8` resolve to identical alignment at every breakpoint, matching `.admin-route-surface` (`max-width: 80rem`) in `/admin`.

### Radius Scale
- `rounded-sm` (`6px`): micro pills, inline highlights
- `rounded-md` (`8px`): inline code, compact tags, tight controls
- `rounded-lg` (`10px`): compact form controls, secondary actions, small thumbnails
- `rounded-xl` (`12px`): default form controls, primary buttons, callout wells, inner tiles
- `rounded-2xl` (`16px`): cards, dialogs, editorial blocks, video frames, dark panels
- `rounded-3xl` (`20px`): deliberate hero/portrait frames
- `rounded-full`: circular avatars and status pills
- Form controls, dialogs, alert dialogs, and tab lists stay on crisp `rounded-lg` / `rounded-xl` / `rounded-2xl` geometry (never pill-like `rounded-4xl`).

### Unified Form-Control Size Scale
Shared inputs (`Input`, `InputGroup`, `SelectTrigger`, `NativeSelect`) expose a single two-tier density scale:
| Size | Height & Radius | Text Scale | Usage |
| --- | --- | --- | --- |
| `default` | `h-11 rounded-xl` (`44px`, `12px`) | `text-base md:text-sm` | Auth, account, contact, checkout, and storefront search forms (WCAG touch target + avoids iOS focus zoom) |
| `compact` (alias `sm`) | `h-9 rounded-lg` (`36px`, `10px`) | `text-sm` | Dense operational filters, inline toolbars, and `/admin` table controls |

### Z-Index Stacking Tiers
Every fixed, sticky, and portal layer follows one predictable vertical stack:
| Tier | Class | Surfaces |
| --- | --- | --- |
| Sub-bars & contextual bars | `z-30` | `MobileActionBar`, desktop `AdminHeader` breadcrumb bar, sticky secondary toolbars |
| Top navigation bars | `z-40` | `PublicNavigationBar`, `LearningNavbar`, mobile `AdminHeader` |
| Overlays & floating portals | `z-50` | Radix `Dialog`, `AlertDialog`, `Sheet`, `SelectContent`, `DropdownMenuContent`, Sonner toasts |
| Keyboard skip link | `z-[60]` | `SkipToMainContent` so keyboard focus always clears sticky headers and overlays |

### Elevation
- `shadow-[var(--shadow-sm)]`: Resting cards and clean UI panels
- `shadow-[var(--academy-shadow-card)]`: Sticky purchase cards, hero photos, featured navy panels
- `shadow-[var(--academy-shadow-card-hover)]`: Interactive hover elevation on primary cards (`CourseCard`, `BundleCard`)

---

## 4. Admin Operations Token Inheritance

`/admin` routes (`data-admin-visual-system="operations-v2"`) inherit all color, typography, radius, and status tokens directly from `src/app/globals.css` rather than maintaining a separate palette:
- `src/app/admin/admin-theme.css` is intentionally layout/width only (9 lines: `.admin-theme` foreground inheritance + `.admin-route-surface` `max-width: 80rem` rail, zero hex literals or `!important` overrides).
- Operational density (7-menu sidebar, quiet borders, compact tables with `adminStackedTableClass` mobile cards, explicit confirmation dialogs) is composed through `AdminOperations` primitives over the shared shadcn UI components (ADR 0007, ADR 0025).

---

## 5. Visual Restraint Rules

1. **One primary blue per viewport:** Reserve `bg-primary` (`#0062cc`) for the page's primary conversion or learning action. Secondary navbar actions (`สมัครสมาชิก`) use high-contrast ink (`bg-foreground text-background`).
2. **Restrained Studio Course Artwork:** Courses without custom thumbnails share the same brand-black (`--navy`) studio base with a restrained topic glow, pill, and accent rule (AI violet, React/Next sky, JS/TS amber, Git emerald, Web rose, Core cyan).
3. **Contract Enforcement:** Every token and primitive invariant is checked automatically under `tests/design/` (`brand-color-contract`, `no-raw-colors-contract`, `min-text-size-contract`, `public-type-scale-contract`, `home-spacing-contract`, `course-cover-transition-contract`, and `design-system-v2-contract`) alongside `tests/components/admin-operations-ui.test.tsx`.

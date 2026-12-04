# Visual consistency specimen

สถานะ: นำไปใช้งานแล้วและปรับเทียบให้ตรงกับ Design System v2 ([docs/design/system.md](../design/system.md), [ADR 0024](../adr/0024-design-system-v2.md))
ตั๋ว: [จัดระเบียบ visual consistency และ design-system usage](https://github.com/ohmiler/milerdev/issues/16)

เอกสารนี้สรุปแนวทางความสม่ำเสมอของ visual system และสัญญาการใช้งาน primitive ระหว่างหน้าต่าง ๆ ของ MilerDev โดยอิงสถานะโค้ดปัจจุบัน

## Thesis ที่คงไว้

MilerDev ใช้ภาพแบบ Crisp Precision Studio (พื้นสว่าง `#ffffff` / `#f6f8fb` อ่านภาษาไทยง่าย ใช้ Primary Blue `#0062cc` เพื่อชี้การกระทำหลัก ใช้ MilerDev Cyan `#00abff` เป็น brand accent และใช้ Deep Obsidian Navy `#0b1526` เฉพาะบริบทที่ต้องเน้นหลักฐาน สื่อ หรือสถานะ)

ความกลมกลืนควรมาจากลำดับชั้นที่เดาได้ ไม่ใช่ทำให้ทุกหน้าหน้าตาเหมือนกัน:

1. แต่ละ region มี primary action เดียว
2. แต่ละหน้ามี surface ที่เด่นที่สุดเพียงจุดเดียว
3. supporting content ใช้ border และ spacing ก่อนเพิ่มสีหรือเงา
4. feedback state ใช้ primitive เดิมตามความหมาย
5. media/artwork ที่ต้องมืดหรือมีสีเฉพาะเนื้อหาเป็นข้อยกเว้นที่ตั้งชื่อและจำกัดขอบเขต

## Specimen: canonical contracts

### A. Public catalog/editorial header

หน้า public ระดับ collection และ support (`/courses`, `/faq`, `/about`, `/contact`, และหน้าเนื้อหาผ่าน `PublicContentHeader`) ใช้ `PublicPageHeader` เป็น seam เดียวกัน:

```text
CANONICAL (PublicPageHeader)
┌────────────────────────────────┐
│  ◌ accent 1 จุดตาม variant     │
│  H1 text-h1 (Anuphan)          │
│  lede + optional evidence slot │
└────────────────────────────────┘
```

Canonical contract:

- ใช้ `PublicPageHeader` เป็น seam เดียวสำหรับหน้า public ระดับ collection/support
- คง spacing, container rail (`max-w-7xl` / `80rem`) และ type scale (`text-h1` / `text-h2` via `SectionHeader`) ตาม `docs/design/system.md`
- จำกัด variant ตามบทบาท (`story`, `catalog`, `task`) โดยไม่รับ arbitrary gradient/class จาก route
- evidence เป็น optional slot สำหรับสถิติหรือทางเลือกถัดไป; หน้าที่ไม่มี evidence ใช้ title/description split เดิม
- course detail และ bundle detail คง header เฉพาะ conversion journey เพราะ hierarchy ต่างจาก collection page

### B. Account shell navigation

```text
CANONICAL (LearnerAccountShell)
┌──────────────┬──────────────────┐
│ [icon] ปัจจุบัน│                  │
│ [icon] ใบรับรอง│     content      │
│ [icon] ชำระเงิน│                  │
└──────────────┴──────────────────┘
  navigation Button contract
```

Canonical contract:

- ใช้ `Button` แบบ `navigation` หรือ primitive ที่ compose จาก contract เดียวกัน
- active state มี `aria-current="page"`, foreground/background ที่อ่านได้ และไอคอน Lucide ที่มีความหมาย
- inactive state ไม่ใช้ glyph `↗` เพราะ link ภายในระบบไม่ได้เปิดปลายทางภายนอก
- mobile เปลี่ยน layout ได้ แต่ลำดับ เมนู และ active semantics ต้องเหมือน desktop

### C. Surface hierarchy

```text
Public discovery  : light canvas (#ffffff / #f6f8fb) → default cards → 1 primary action
Commerce detail   : light evidence → 1 dominant conversion card
Auth/account      : light canvas → 1 white task card (+ optional navy context card on recovery)
Learning          : light workspace → dark player only → neutral curriculum
Proof/status      : navy evidence slab → white action/recovery slab
Admin operations  : muted canvas (#f6f8fb) → white operational sections (inherits globals.css tokens)
```

กติกา card:

- `Card` default ใช้กับ containment ทั่วไป; supporting card ใช้ border/ring โดยไม่เพิ่มเงาเฉพาะหน้า
- เงาชัดใช้เฉพาะ dominant/overlay surface
- `homeMedia`, `homeProgress`, `homeNext` คงเป็น Home-only variants
- dark player, `CourseArtwork` (Deep Obsidian Navy studio base), receipt media และใบรับรอง (MilerDev brand artifact เดียวตาม ADR 0025) เป็น scoped exceptions ที่ควบคุมด้วย semantic tokens

### D. Action and feedback states

| Intent | Canonical primitive | กติกา |
|---|---|---|
| primary task | `Button` default (`bg-primary`) | หนึ่งจุดเด่นต่อ region |
| secondary task | `Button` outline / secondary | ไม่แข่งกับ primary |
| tertiary/navigation | `Button` ghost / navigation | รักษา hit target และ focus state เดียวกัน |
| irreversible action | destructive variant / `AlertDialog` | ต้องระบุผลลัพธ์ก่อนยืนยัน |
| inline status | `Alert` | ใช้ info/warning/success/destructive ตามความหมาย |
| no results/no data | `Empty` | มีสาเหตุสั้น ๆ และ next action เมื่อมี |
| initial predictable loading | `Skeleton` | geometry ต้องใกล้เนื้อหาจริง |
| named task dialog | `DialogShell` | title/description/focus contract เดียวกัน |
| transient acknowledgement | Sonner toast | ไม่ใช้แทน error ที่ผู้ใช้ต้องแก้ |

ทุก interactive state ต้องมี default, hover, focus-visible, disabled และ pending เมื่อการกระทำนั้น async; animation ระบุเฉพาะ property ที่เปลี่ยนและเคารพ `prefers-reduced-motion`

## Token and rhythm contract

| Dimension | Keep | Normalize |
|---|---|---|
| Fonts | `Anuphan` สำหรับหัวข้อ (`--font-display`), `IBM Plex Sans Thai` สำหรับเนื้อหา (`--font-body`), `JetBrains Mono` สำหรับโค้ด (`--font-code`) | ไม่เพิ่ม font family ใหม่ |
| Brand color | Primary Blue `#0062cc` + MilerDev Cyan `#00abff` + Deep Obsidian Navy `#0b1526` | ใช้ semantic token (`globals.css`) แทน hex/raw palette ทั้งฝั่ง public และ `/admin` |
| Public H1 | `text-h1` (`--type-h1`), semibold | ใช้ผ่าน page-family seam เดียว |
| Home / Campaign H1 | `text-hero` / `text-display`, bold | คงเฉพาะ Home hero และหน้าแคมเปญ |
| Section H2 | `text-h2` ผ่าน `SectionHeader` | ไม่กำหนดขนาดหัวข้อเองต่อ route |
| Thai body & caption | `text-body` (`1rem`, `leading 1.75`) และ `text-caption` (`13px` floor) | ห้ามใช้ `text-xs` บนข้อความภาษาไทยฝั่ง non-admin |
| Form controls | `default` (`h-11 rounded-xl`) และ `compact` (`h-9 rounded-lg`) | ใช้ scale เดียวกันใน `Input`, `InputGroup`, `SelectTrigger`, `NativeSelect` |
| Container rail | `80rem` (`max-w-7xl`), gutters `16 / 24 / 32px` | ใช้ `.container`, `max-w-7xl` และ `.admin-route-surface` ให้ตรงกัน |
| Z-index tiers | `z-30` sub-bars, `z-40` top navbars, `z-50` Radix overlays, `z-[60]` `SkipToMainContent` | ไม่ตั้งค่า z-index นอกลำดับชั้นนี้โดยไม่มีเหตุผล |
| Home sections | spacing rhythm ตาม ADR 0021 | frozen ตาม ADR; ตรวจสอบผ่าน `home-spacing-contract` |
| Action stack | gap ขั้นต่ำ `12px` | ไม่วาง destructive ชิด primary โดยไม่มีการแบ่งกลุ่ม |

## Implementation status inventory

| Area | Current state | Contract / Reference |
|---|---|---|
| Public header seam | รวมหน้า collection/support (`/courses`, `/faq`, `/about`, `/contact`, `PublicContentHeader`) บน `PublicPageHeader` แล้ว | `tests/design/public-type-scale-contract.test.ts` |
| Account navigation | `LearnerAccountShell` ใช้ navigation contract และไอคอน Lucide พร้อม `aria-current="page"` | `tests/components/learner-account.test.tsx` |
| Color & surface tokens | ย้ายมาใช้ semantic tokens ใน `src/app/globals.css` ทั้ง non-admin และ `/admin` (`admin-theme.css` เหลือเฉพาะ layout/width) | `tests/design/brand-color-contract.test.ts`, `tests/design/no-raw-colors-contract.test.ts`, `tests/design/design-system-v2-contract.test.ts` |
| Explicit transitions | UI primitives ใน `src/components/ui/*` ระบุ transition property ชัดเจนและรองรับ `motion-reduce` | `src/components/ui/*` |
| Scoped dark surfaces | `LearnPageClient` player, `CourseArtwork` (Deep Obsidian Navy studio base) และ `CertificateCard` (MilerDev brand artifact ตาม ADR 0025) ถูกจำกัดขอบเขตชัดเจน | `tests/design/design-system-v2-contract.test.ts`, `tests/components/learning-workspace.test.tsx` |

## Explicit non-goals

- ไม่เพิ่ม font family หรือ dark mode ใหม่นอกเหนือสัญญาปัจจุบัน
- ไม่ทำให้ Home, commerce, learning, proof และ `/admin` ใช้ layout เดียวกัน
- ไม่เปลี่ยน auth, enrollment หรือ payment authority ผ่านงานปรับเอกสารหรือ visual consistency

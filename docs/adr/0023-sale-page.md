# ADR 0023: A shareable sale page at /sale

- Status: Accepted (the owner approved the mockup on 2026-12-01 and asked for it to be built). Amended on 2026-12-27 by [ADR 0029](0029-cache-the-sale-and-bundle-pages.md): the page is cached for 15 minutes, and what a member owns is asked for in the browser. Amended on 2026-12-29: the page and its share picture open on black (`docs/design/system.md`, "Page Patterns").
- Date: 2026-12-01
- Decision owners: MilerDev owner and engineering
- Scope: The new `/sale` page, its share image, and the promotion bar's link
- Keeps: the course and bundle pricing rules (`src/lib/commerce`), the bundle checkout, ADR 0021's white ground and navy for emphasis, ADR 0022's course cards and FAQ
- Mockup: https://claude.ai/artifact/RrmE2uUoQDg4hmC2kxYmkn (private to the owner)

## Context

The December 2026 promotion has two offers: every course at half price, and the four-course bundle at ฿2,990. The owner wants one link to share on Facebook, LINE and X. The bundle page sells only the bundle, and a link to it would show the bundle's new price once the bundle is repriced on 1 January.

## Decision

`/sale` is a page of its own that always describes the promotion running now.

1. **Hero (black since 2026-12-29, white before):** the sale's name from the month it ends in ("โปรธันวาคม"), the promotion label with its discount picked out, the bundle line ("หรือเรียนครบ 4 คอร์ส ฿2,990"), a countdown on the visitor's clock, the two ways to buy, and the bundle's covers with what it saves against regular prices.
2. **The bundle (`#pack`):** its courses with their regular and sale prices, the price against buying separately at regular prices and today, and the bundle page's own buy button (`BundleEnrollButton`), so ownership, price and payment stay in one place. The bundle's reads moved from the bundle page into `src/lib/bundles/bundle-detail.ts`, unchanged, so both pages use them.
3. **Single courses (`#courses`):** every published course as a course card, the learning path first.
4. **Proof:** the founder, the channel numbers, the verified rating and the reviews Home picks.
5. **Questions:** "when does it end", answered from the end date, then five answers from the FAQ page.
6. **Share:** Facebook, LINE and X share links, copy link, and the phone's own share menu where the browser has one.
7. **Closing band** with the end time and countdown, and on a phone a bottom bar with the bundle price until the bundle's buy button is on screen.

The bundle shown is the one Home offers (`pickHomeBundle`). Without a bundle on sale the page sells single courses only.

### When there is no promotion

The page says the promotion has ended and links to the catalog, with `noindex`, so links already shared never end on a 404.

### Search and sharing

- Title, description and canonical come from the same facts as the page (`describeSaleSeo`); the page carries Product markup for the bundle with `priceValidUntil`.
- `opengraph-image.tsx` draws the share picture from today's prices and end date, in the page's first-screen look (amended 2026-12-01 at the owner's request): the discount and the bundle line on black, the bundle's covers, price and saving on a raised panel, and the address. It loads only the characters it needs from Google Fonts as TrueType, because the renderer cannot read the site's woff2 files, and inlines the covers so one slow cover cannot break the picture. The picture is cached for an hour.
- The sitemap lists `/sale` while a promotion runs.

### The promotion bar

The bar above the navigation links to `/sale` ("ดูโปร") instead of the catalog.

## Consequences

- The share image reads its colours from the theme tokens in `globals.css` at startup, because the renderer has no CSS variables; it fails to start if a token it needs is renamed (a unit test reads the same tokens).
- The share image needs Google Fonts at render time. If the font cannot load, the image fails and shared links show no picture until the next render.
- Covers are converted to JPEG when the picture is drawn (ADR 0026). If a cover cannot be fetched or converted, the picture keeps the price panel and leaves that cover out.

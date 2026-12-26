# ADR 0029: The sale page and the bundle pages are cached

- Status: Accepted
- Date: 2026-12-27
- Decision owners: MilerDev owner and engineering
- Scope: `/sale`, `/bundles/[slug]`, and how both learn what a signed-in member already owns
- Amends: ADR 0023, which had prices, the end date and the member's courses read on every request

## Context

On 2026-12-26, 4 to 6 of every 12 to 20 slow requests to `/sale` and to the bundle page answered 503 with Cloudflare's `error code: 1102`, "Worker exceeded resource limits". Home and the course pages, which are cached, never failed. Production Smoke stayed green throughout, so it does not catch this.

Both pages were drawn from scratch for every visit, only because they read the session. Measured in the local Worker runtime (which adds about 30 ms), on the first request after a start:

| Page | Drawn for every visit | From the cache |
| --- | --- | --- |
| `/sale` | 391 ms CPU | 47 ms |
| Bundle page | 344 ms CPU | 31 ms |

A page that a promotion links to has to open every time.

## Decision

1. **Both pages are cached for 15 minutes** (`revalidate = 900`) and are the same for everyone. A stale page is served while the new one is made. Each refresh writes to KV, so the time is not shorter. Admin edits to courses, lessons, bundles, tags and reviews purge both at once (`revalidateOfferPages`), so a price change does not wait. The bundle pages are purged with type `layout`: the page sits in the `(detail)` route group, so `page` would match nothing.
2. **What a member owns is asked for in the browser**, from `GET /api/bundles/[id]/ownership`, only when someone is signed in (`BundleOwnershipProvider`). Until the answer arrives the buy button says it is checking; if the check fails it offers another try, not the price. This decides only what the page offers. The order review still checks ownership on the server before any payment.
3. **A failed read is never saved as "the sale has ended".** `readSale` throws, so the last good page stays up. Only `next build`, which has no database, may render without data.
4. **The end of a promotion** is on the visitor's clock. The first visit after the end may get the page made before it, so `PromotionEndRefresh` asks for the page again, with growing waits over 17 minutes, until the promotion is gone. It waits while a checkout is open. The server decides the amount to pay, so an old page cannot sell at an ended price.
5. **`?payment=cancelled`** on a bundle page is read in the browser, so the page does not depend on the query string.

## Consequences

- A signed-in member who owns the whole bundle sees its price for a moment before their access.
- A bundle page changed directly in the database, not through the admin, is up to 15 minutes old.
- Other pages that are drawn for every visit (sign-in, catalog, checkout, lessons, dashboard) keep the same exposure. This ADR does not raise the Worker's limit; the plan and its CPU limit are the owner's to check in the Cloudflare dashboard.

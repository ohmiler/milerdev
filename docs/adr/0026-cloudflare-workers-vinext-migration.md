# ADR 0026: Migrate Production App Runtime to Cloudflare Workers (`vinext`), Better Auth, and Hyperdrive

- **Status:** Accepted (Implemented). Superseded in part by [ADR 0027](0027-keep-data-in-d1-and-leave-railway.md): the database is Cloudflare D1, not Railway MySQL through Hyperdrive, and Railway is no longer a fallback.
- **Date:** 2026-12-08

## Context

MilerDev previously ran its Next.js App Router application on Railway alongside Railway MySQL. To lower latency for Thai learners via edge execution in Bangkok (`BKK`), simplify scaling and cost, and gain native edge WAF rate limiting while keeping the existing MySQL database and schema intact, we migrated the application runtime to Cloudflare Workers.

## Decision

1. **Runtime (`vinext` + `@cloudflare/vite-plugin` + `cf` CLI):**
   - Serve the Next.js App Router application on Cloudflare Workers with Workers Static Assets (`cloudflare.config.ts`, `vite.config.ts`, `worker/index.ts`).
   - Use Cloudflare KV (`VINEXT_KV_CACHE`) via `kvDataAdapter()` for ISR caching.
   - Use Cloudflare Images (`IMAGES`, added on 2026-12-29) only to turn covers into JPEG for the share pictures, whose renderer cannot read WebP. The free plan covers 5,000 different pictures a month and answers an error past that instead of charging. Site images are not resized by it.
   - Read the site's own files on the server through the `ASSETS` binding, not by a request to `milerdev.com`: that request failed on the live Worker while the same build worked on a local machine.
   - Disable `workers.dev` and `previewUrls` in production; bind `milerdev.com` and `www.milerdev.com` as Custom Domains.
2. **Database (Cloudflare Hyperdrive → Railway MySQL), superseded by ADR 0027:**
   - Connect `mysql2` + Drizzle to Railway MySQL through Cloudflare Hyperdrive (`HYPERDRIVE` binding) with **query caching disabled** (`caching.disabled = true`) so payments, enrollments, and auth state are always read fresh.
   - Configure `mysql2` on Workers with `disableEval: true` and `maxIdle: 0` (avoiding `eval` and cross-request socket reuse while Hyperdrive pools origin connections).
3. **Authentication (Better Auth + WebCrypto PBKDF2):**
   - Replace `next-auth` v5 beta (incompatible with Workers/vinext) with `better-auth` mounted at `/api/auth/[...nextauth]` for route compatibility.
   - Replace native `argon2` with WebCrypto `PBKDF2-SHA256` (100,000 iterations) for new hashes while keeping pure-JS `@noble/hashes/argon2.js` and `bcryptjs` verifiers for legacy password hashes.
4. **Security & Secrets:**
   - Store all Worker runtime configuration and credentials as encrypted Cloudflare Worker **Secrets** (never committed to this public repository, and preserved across `cf deploy`).
   - Protect sensitive auth, contact, and OG image endpoints with Cloudflare WAF Rate Limiting (`http_ratelimit`).
5. **CI/CD:**
   - Build both `npm run build` and `npm run build:vinext` in `.github/workflows/ci.yml`.
   - Deploy `production` pushes via `.github/workflows/deploy-cloudflare.yml` (runs `npm run deploy:vinext` with `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`). It first ran `npm run db:migrate` against `PRODUCTION_DATABASE_URL`; D1 migrations replaced that step (ADR 0027).
   - Trigger `.github/workflows/production-smoke.yml` automatically on `workflow_run` completion of `Deploy Production`.

## Consequences

- `milerdev.com` is served directly from Cloudflare Edge (`BKK`) with ~35 ms Worker startup time.
- That only holds with Smart Placement off (2026-12-28). `placement: { mode: "smart" }` was set while the database was Railway MySQL and stayed on after the move to D1. It ran the whole Worker in Tokyo and sent files under `public/` and `/_next/static/` there too: `robots.txt` took 1.06 s (median of 221 requests) through Tokyo and about 0.06 s in three of the four requests answered in Bangkok, all measured from one connection in Thailand. The cost of running in Bangkok is about 0.3–0.45 s (measured after the change) for each D1 query that waits for the one before it, so a page asks for everything it can in one go: the session is read once per page in one joined query (`getRequestSession`, Better Auth `joins`), the dashboard needs one more wait and a lesson two, one to decide on access and one for the lesson. `tests/integration/learner-page-reads.mysql.ts` and `session-read.mysql.ts` hold those numbers. Cloudflare can only place a Worker as one unit; running database work near D1 again would need a second Worker behind a service binding.
- Rollback is instantaneous via Cloudflare Worker Versions (code-only; forward-only migrations remain applied). The overlap window in which Railway could take the traffic back has ended (ADR 0027).
- Repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are required in GitHub Actions for automated production deploys. `PRODUCTION_DATABASE_URL` is no longer used (ADR 0027).
- A deploy replaces every file under `/_next/static/` at once, and the asset server marks even a missing one as immutable for a year. A page that was open during a deploy can therefore ask for a script that is gone. The error screens recognise this, fetch the file again past the browser's cache and reload once (`src/lib/runtime/missing-page-file.ts`, 2026-12-28).

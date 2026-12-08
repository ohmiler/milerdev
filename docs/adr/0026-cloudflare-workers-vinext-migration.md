# ADR 0026: Migrate Production App Runtime to Cloudflare Workers (`vinext`), Better Auth, and Hyperdrive

- **Status:** Accepted (Implemented)
- **Date:** 2026-12-08

## Context

MilerDev previously ran its Next.js App Router application on Railway alongside Railway MySQL. To lower latency for Thai learners via edge execution in Bangkok (`BKK`), simplify scaling and cost, and gain native edge WAF rate limiting while keeping the existing MySQL database and schema intact, we migrated the application runtime to Cloudflare Workers.

## Decision

1. **Runtime (`vinext` + `@cloudflare/vite-plugin` + `cf` CLI):**
   - Serve the Next.js App Router application on Cloudflare Workers with Workers Static Assets (`cloudflare.config.ts`, `vite.config.ts`, `worker/index.ts`).
   - Use Cloudflare KV (`VINEXT_KV_CACHE`) via `kvDataAdapter()` for ISR caching.
   - Disable `workers.dev` and `previewUrls` in production; bind `milerdev.com` and `www.milerdev.com` as Custom Domains.
2. **Database (Cloudflare Hyperdrive → Railway MySQL):**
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
   - Deploy `production` pushes via `.github/workflows/deploy-cloudflare.yml` (runs `npm run db:migrate` when `PRODUCTION_DATABASE_URL` is configured, then `npm run deploy:vinext` with `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`).
   - Trigger `.github/workflows/production-smoke.yml` automatically on `workflow_run` completion of `Deploy Production`.

## Consequences

- `milerdev.com` is served directly from Cloudflare Edge (`BKK`) with ~35 ms Worker startup time.
- Rollback is instantaneous via Cloudflare Worker Versions (code-only; forward-only MySQL migrations remain applied), or by restoring Railway CNAME records during the temporary overlap window.
- Repository secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `PRODUCTION_DATABASE_URL` are required in GitHub Actions for automated production deploys.

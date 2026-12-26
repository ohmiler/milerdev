# ADR 0027: Keep production data in Cloudflare D1 and leave Railway

- Status: Accepted (the data moved on 2026-12-08; the owner asked to stop using Railway on 2026-12-26)
- Date: 2026-12-26
- Decision owners: MilerDev owner and engineering
- Scope: Where production data lives, how code and data are recovered, and the end of Railway
- Supersedes: in [ADR 0026](0026-cloudflare-workers-vinext-migration.md), decision 2 (Hyperdrive to Railway MySQL), the `npm run db:migrate` and `PRODUCTION_DATABASE_URL` step in decision 5, and the Railway fallback and that secret under Consequences. The rest of ADR 0026 stands.

## Context

ADR 0026 moved the application to Cloudflare Workers and kept the data in Railway MySQL behind Hyperdrive. Later the same day #438 moved the data to Cloudflare D1. No ADR recorded that second move, so ADR 0026 still named MySQL as the database and Railway as a way back.

Two things followed:

- The Railway service still tracked the `production` branch, so Railway kept deploying releases next to Cloudflare until 2026-12-26.
- The Railway database received no writes after the move. Pointing the domain back at Railway would have hidden every sign-up, payment and enrollment made since.

## Decision

1. Production data lives in Cloudflare D1, through the `DB` binding in `cloudflare.config.ts`. Its schema changes only through `drizzle-d1/`, applied by `.github/workflows/deploy-cloudflare.yml`.
2. Railway is not a fallback. A bad release is undone with Cloudflare Worker versions or a revert, as AGENTS.md describes. Damaged data is recovered with D1 Time Travel.
3. The Railway project, its GitHub environment and the `PRODUCTION_DATABASE_URL` secret are retired. A deploy needs only the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets, plus the bank details in [production-delivery.md](../workflow/production-delivery.md).
4. The owner keeps a final copy of the MySQL data outside this repository. Before Railway was shut down, that copy was restored into a temporary MySQL server and compared with D1.

## Consequences

- One provider now holds the application, its data and the built-in backups. A copy outside Cloudflare exists only when someone makes one.
- D1 Time Travel restores to any minute in the last 7 days on Workers Free, or 30 days on Workers Paid ([Cloudflare](https://developers.cloudflare.com/d1/reference/time-travel/)). A mistake found later than that needs a separate copy.
- A Time Travel restore overwrites the live database in place, so it also removes everything written after the chosen point. Only the owner decides to run it. It has not been rehearsed.
- `drizzle/`, `docker-compose.yml`, the `docker:*` scripts and `scripts/migrate-mysql-to-d1.ts` describe the retired MySQL database. Removing them is a separate change that needs the owner's approval.

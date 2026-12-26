# ADR 0017: Deploy merged work without waiting for "deploy"

- Status: Accepted (the owner asked for this change on 2026-11-29 and accepts it by merging the PR that adds this file). Production has since moved from Railway to Cloudflare Workers ([ADR 0026](0026-cloudflare-workers-vinext-migration.md)), so "Railway" below means the host at the time; AGENTS.md has the current deploy and rollback steps.
- Date: 2026-11-29
- Decision owners: MilerDev owner and engineering
- Scope: When finished work on `master` reaches Railway production
- Supersedes: decision 4 of [ADR 0013](0013-deploy-from-a-production-branch.md) ("The owner says 'deploy' when a batch should ship"). The rest of ADR 0013 stands.

## Context

ADR 0013 moved deploys to a `production` branch so that a merge no longer cost the owner a deploy and a wait. That worked: between 2026-10-04 and 2026-11-28 a tier A or B PR took a median of 11 minutes from opening to merge (64 PRs) and a tier C PR took 17 minutes (47 PRs). CI takes about 4 minutes.

The wait moved to the step after the merge. Production was deployed 13 times in the seven weeks after ADR 0013, and the longest gap between deploys was 23 days. #285 was merged on 2026-11-01 and reached production on 2026-11-17. Finished work sat on `master` only because nobody had typed "deploy".

The owner wants the delivery flow to be as lean and fast as possible. By the time a change is on `master` it has already passed the gate that fits its risk: CI for tiers A and B, the owner reading the diff for tier C. The word "deploy" added a second approval for the same change without adding a check.

## Decision

1. The agent deploys `master` without being asked, once, at the end of a turn in which it merged into `master`.
2. The owner's "merge" on a tier C PR also approves deploying it.
3. The three checks from ADR 0013 still run before every deploy: CI passed on the latest `master` commit, the previous deploy's `Production Smoke` succeeded, and no migration removes something the code in production still uses. If a check fails, the agent does not deploy and reports it.
4. The agent does not deploy when the owner has said to hold deploys, or when the only changes waiting are docs or tests.
5. After the push the agent checks the Railway deployment and `Production Smoke` and reports what shipped and the result. A failed deployment or smoke run is reported first, and nothing more is merged until it is resolved.
6. The owner can still say "deploy" at any time, and still rolls a bad deploy back in Railway.

## Consequences

- Merged work reaches production within the same turn, not days later. The owner's messages drop to "merge" for tier C PRs.
- Each deploy carries fewer PRs, so a failure is easier to trace to one change.
- The owner no longer chooses the moment of each deploy. To keep something off production, the owner says to hold deploys, or leaves the tier C PR unmerged.
- Nobody is asked to look at production after each deploy, so the checks after the push matter more. `Production Smoke` covers three public journeys and no payment or email path; a scheduled smoke run and an alert are the natural next step and are not part of this decision.
- The rule that the code that stops using a column and the migration that removes it ship in separate deploys is unchanged, and is easier to keep because deploys are smaller.

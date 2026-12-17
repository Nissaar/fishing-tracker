# AGENTS.md: Fishing Tracker Pro (app name `nulapess`, public site nulapess.app)

Briefing for an AI assistant opening this repo (written 2026-12-17). If code and this file disagree, the code wins; fix this file in the same change.

## Start here
- **What it is:** a fishing log for anglers in Mauritius: trips and catches, daily conditions (weather, tides, sun and moon times), events, leaderboard, admin panel with approval of visitor submissions.
- **Stack / layout:** React 19 (Create React App, Tailwind 3) in `frontend/` behind nginx; Node 24 + Express 5 in `backend/`; PostgreSQL 15; Python helper for the Meteo scraper; `e2e/` Playwright suite; `init.sql` creates the first schema, then `backend/migrations/` (numbered files, recorded in `schema_migrations`) are applied by the backend at start-up. `marketing/` holds site material.
- This repo is one of the owner's homelab projects (GitHub `Nissaar/<name>`). The whole homelab is documented in the private repo `Nissaar/self-hosted` (`AGENTS.md` root map, `docs/ARCHITECTURE.md`, `docs/OPERATIONS.md`); you do not need it to work here.
- **Checks before a PR (CI runs the same):** `cd backend && npm test`; `e2e/` Playwright (workflow `E2E Tests`, README of `e2e/`); after a merge `Post-Merge Prod Check` looks at production (it skips with a warning when a runner cannot reach it).
- In the owner's tooling the app is called `nulapess`; its repo and update unit are `fishing-tracker`.
- The backend logs bursts of error lines from the marine-data API every few minutes; the automatic deploy check allows 10 error lines for this app instead of 5. Do not raise log noise further.

## Deploy path (production service)
- Push to `main` runs `Build image` (GitHub Actions) which publishes `ghcr.io/nissaar/fishing-tracker-backend` (and the frontend image) to ghcr.io. The owner's server pulls that image through its own tooling; since 16 Dec 2026 a new image is deployed by itself (database dump first, 60-second checks, automatic rollback, one message to the owner). A green merge to `main` reaches production within minutes.
- **A rollback puts the previous image back but does NOT undo database migrations.** Keep every migration backward compatible with the previous release (add columns/tables first, drop or rename in a later release), or an automatic rollback leaves a broken database.
- Optional error reporting through `SENTRY_DSN` (the DSN lives only in the server's env file).

## Rules (always)
- **No private details in this public repo or its PRs**: no server IPs or hostnames, SSH details, env-file paths, tokens, DSNs, recovery codes, tailnet names. Use placeholders. Real values live outside git.
- Stage files by name (`git status --short` first, never `git add -A`); no signature or attribution lines in commits, PRs or release notes; keep commit titles plain.
- Everything must stay free: no new paid service, no new hosted dependency without the owner's say.
- Floating image tags are the owner's decision (no pinning).
- Docs change in the same PR as the code: this file and `README.md` must stay true.
- `Mirror to GitLab` may show red: GitLab refuses the force-push to its protected branch. It says nothing about your change; do not "fix" it in code.

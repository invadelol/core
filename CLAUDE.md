# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

core is invade.lol: an AdonisJS 6 app that serves both the JSON API (used by the site and the Invade desktop app) and the website itself (Inertia + Vue 3 with SSR, Tailwind 4). Data: PostgreSQL via Lucid (players, devices), ClickHouse (match analytics), Redis (cache), S3-compatible storage (MinIO locally, R2 in production), Riot API as the source.

## Commands

```bash
make dev              # first run creates .env and stops (fill APP_KEY via `node ace generate:key`, and RIOT_API_KEY); then: install, docker compose up, migrations, dev server on :3333
make up / make down   # Docker services only (postgres, redis, clickhouse, minio)
npm run dev           # dev server with HMR (services already up)
npm run lint          # ESLint (AdonisJS config); `npm run format` for Prettier
npm run typecheck
npm test                                        # Japa: unit + functional suites
node ace test unit                              # one suite
node ace test --files tests/unit/foo.spec.ts    # one file; `--tests "title"` for one test
node ace migration:run && node ace clickhouse:migration:run   # Postgres + ClickHouse migrations
node scripts/sync_ui.mjs ../ui                  # refresh vendor/invadelol-ui after a package change, then commit vendor/
```

Local tooling uses npm (Makefile); the Docker image builds with Bun from `bun.lock`, so a dependency change updates both lockfiles.

## Architecture

- **Routes** are all in `start/routes.ts`: `/api/*` (JSON; `/api/desktop/*` is the desktop app's signed machine-to-machine API, guarded by `desktop_auth_middleware`), `/cdn/*` (the game-art proxy, see `docs/cdn.md`), and the Inertia pages. Controllers in `app/controllers/` stay thin; logic is in `app/services/`. Imports use the `#services/*`, `#models/*`… aliases from `package.json`.
- **Riot access** goes through `app/services/riot/` and the quota middleware; player lookup is regionless (Riot ID → PUUID → probe platforms, only 404s advance; README "Multi-region player lookup").
- **Analytics** live in ClickHouse: queries and ingestion in `app/services/analytics/`, schema in `clickhouse/migrations/` (its own migration runner, separate from `database/migrations/`). Stats pages are precomputed into cells and warmed (`start/stats.ts`, production only).
- **Desktop contract:** `docs/desktop-sync.md` is the spec both repos implement (onboarding, match uploads, signing). Services in `app/services/desktop/`; uploads are behind environment switches (`switches.ts`), off by default. Change the doc together with the code.
- **Frontend:** pages in `inertia/pages/` (resolved by name from controllers' `inertia.render`), shared logic in `inertia/lib/`, components in `inertia/components/`, SSR entry `inertia/app/ssr.ts`. Match and profile views come from `@invadelol/ui` (wired in `inertia/app/ui.ts`); change them in the package, not here.
- **Tests:** `tests/unit` (2 s timeout) and `tests/functional` (HTTP server started by `tests/bootstrap.ts`, fixtures in `tests/fixtures/`).

More in `docs/`: `design.md` (tokens, themes), `player-profile.md`, `performance.md`, `cdn.md`.

## Rules

- **Design:** read the Invade design system before you change or add any page or component: [DESIGN.md](https://github.com/invadelol/ui/blob/main/DESIGN.md) in `@invadelol/ui` (locally `../ui/DESIGN.md`). One art direction for the app, this site and its landing pages. Use its tokens, layers, radii, type scale and recipes; run its checklist before you ship.
- **Site materials:** the page-level ones live here: `inertia/css/app.css` (ground, grain, `--edge`, `--sheet-light`, `--window-depth`, landing easings) and `inertia/css/components.css` (`.lit-sheet`, `.app-window`).
- **Keep each page's layout.** Only the look and shared components come from the app.
- **Public repo:** never commit real Riot IDs or puuids, `.env` or the Riot key. Images only through `/cdn/<patch>/…`. The home page and other public pages never call Riot.

# JobMarket

A two-part project:

1. **Ingestion pipeline** (`/src`) — fetches and normalizes jobs from 9 sources into one canonical schema. Backend module described below.
2. **Frontend monorepo** (`/apps`, `/packages`) — Next.js user app + admin back-office, wired to live Supabase with an opt-in mock fallback for offline dev.

See [Frontend (monorepo)](#frontend-monorepo) at the bottom for the apps.

---

## JobMarket ingestion pipeline

Standalone TypeScript/Node module that fetches job listings from the remote boards
(**RemoteOK**, **Remotive**, **Himalayas**, **Jobicy**, **Arbeitnow**) and curated
public **ATS** boards, normalizes them into **one canonical schema**, and persists
them through an abstracted `JobStore`. **Canada's Job Bank** (open-data CSV) stays
registered but dormant.

It runs and is testable **today with no database and no frontend**. The default
store writes a local JSON file. When the real Next.js/Supabase project exists, the
only change is swapping `LocalJsonJobStore` → `SupabaseJobStore` (one factory line +
implementing two methods). See the big comment block in `src/store/JobStore.ts`.

> **Status of this phase:** fetchers + normalization + local store only.
> Out of scope (by design): scheduling/cron, WhatsApp, any UI, any live Supabase.

---

## Quick start

```bash
npm install
cp .env.example .env       # every active source works with the defaults

# No source needs credentials — run one to see the pipeline work end-to-end:
npm run fetch:remoteok

# Everything, error-isolated (one source failing won't stop the others):
npm run fetch:all

# See what's in the local store:
npm run inspect:store

# Typecheck:
npm run typecheck
```

Each `fetch:*` script prints a run summary plus a few **normalized** jobs to the
console so you can visually verify real data before trusting it. Full records
(including `raw_json`) are written to `data/store/jobs.json`.

---

## What you need to provide (and when)

Nothing is needed to start — every source in `ACTIVE_SOURCE_NAMES` reads a public API
and needs **no credentials**. A source with missing config is **skipped with a clear
message**, never crashing the others.

| Source                                      | Credentials | Env vars |
|---------------------------------------------|-------------|----------|
| RemoteOK / Remotive / Himalayas / Jobicy     | none        | (public APIs; the clients throttle and back off on 429s) |
| Arbeitnow                                   | none        | `ARBEITNOW_VISA_SPONSORED` (default `true`) |
| ATS (Greenhouse / Lever / Ashby)             | none        | curated slugs in `src/sources/ats/companies.ts` |
| Job Bank *(dormant)*                        | none        | (auto-downloads latest monthly CSV) |

---

## Canonical schema

Every source maps into `CanonicalJob` (`src/types.ts`):

```
title, company,
location { city, region, country (ISO-2), lat, lng },
contract_type (full_time|part_time|contract|internship|temporary|other),
is_remote (remote|hybrid|on_site|null — best-effort),
salary_min, salary_max, salary_currency (ISO-4217),
salary_period (hour|day|week|month|year — so salaries are comparable),
category (source's own occupation/field label),
language (ISO-639-1, e.g. fr/en),
posted_date (ISO-8601 UTC),
source_name, source_external_id, source_url,
description (plain text), raw_json (original payload),
fingerprint (sha1 of source_name + ':' + source_external_id)
```

Notes on real-world quirks handled:
- **Job Bank** open data has **no employer column** (so `company` is `null`) and
  **no free-text description** (we synthesize one from real structured fields; the
  full row is kept in `raw_json`). The file is **UTF-16 LE, TAB-delimited** — both
  handled in `src/sources/jobbank/parse.ts`.
- Salary is often free text and is best-effort parsed (`src/util/salary.ts`);
  unparseable values stay `null` with the raw text in `raw_json`.
- `contract_type` is a normalized enum; each source's original value is in `raw_json`.

---

## Project layout

```
src/
  types.ts                 canonical schema (zod) — shared with the future frontend
  config.ts                all env parsing in one place
  store/
    JobStore.ts            the persistence interface (+ Supabase swap checklist)
    LocalJsonJobStore.ts   default: writes data/store/jobs.json
    SupabaseJobStore.ts    STUB + table DDL + where to plug Supabase in
    index.ts               factory: picks store from JOB_STORE env
  sources/
    types.ts               SourceFetcher interface (uniform per-source contract)
    ats/                   curated Greenhouse/Lever/Ashby boards + eligibility curation
    remoteok/ remotive/    complete-set remote boards (per-run expiry)
    himalayas/ jobicy/     windowed remote boards (nightly staleness sweep)
    arbeitnow/             server-side ?visa_sponsorship=true view
    jobbank/               CKAN discovery + download + UTF-16/TSV parse + normalize
    index.ts               source registry + ACTIVE_SOURCE_NAMES
  pipeline/
    runSource.ts           one source end-to-end, fully error-isolated
    report.ts              console reporting
  scripts/                 npm run fetch:* entrypoints
data/
  store/                   local JSON store output (gitignored)
  jobbank/                 downloaded CSVs (gitignored)
```

---

## Swapping in Supabase later (summary)

1. `npm i @supabase/supabase-js`
2. Run `SUPABASE_JOBS_TABLE_SQL` from `src/store/SupabaseJobStore.ts` as a migration.
3. Implement `upsertMany` / `markMissingAndExpire` in `SupabaseJobStore` (sketches
   are inline). Use the **service role** key server-side; never expose it to the
   client bundle.
4. Set `JOB_STORE=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.

Fetchers and normalizers do not change. The full step-by-step is in
`src/store/JobStore.ts`.

### Dropping this into the Next.js repo

This folder is self-contained. Options:
- Keep it as a workspace package (e.g. `packages/ingestion`) and import `CanonicalJob`
  / `createJobStore` from it, or
- Copy `src/` in and run the scripts from a server context (route handler, cron job,
  edge function). Imports are extensionless + bundler-resolution, matching Next.js.

---

## Frontend (monorepo)

The frontend lives in a **pnpm workspace** beside the ingestion pipeline. Two
Next.js 14 applications share a UI package, a typed contract package, and a
seeded mock package kept around as a dev-only fallback. By default both apps
read live Supabase via `apps/{web,admin}/lib/repos/*.real.ts`.

```
apps/
  web/        @jobmarket/web    — user application (5 pages: landing, auth, feed, job detail, profile)
  admin/      @jobmarket/admin  — back-office  (login, dashboard, users, profile, jobs, sources, notifications)
packages/
  types/      @jobmarket/types  — canonical schema (re-exported from src/types.ts) + UI types
  ui/         @jobmarket/ui     — Apple-style design system: tokens + primitives
  mock/       @jobmarket/mock   — dev-only seeded fixtures (~200 jobs + 50 users + 150 notifications + 9 source health records), behind async repos matching the real ones 1:1
```

### Quick start (frontend)

```bash
pnpm install
pnpm dev:web      # → http://localhost:3000  (user app)
pnpm dev:admin    # → http://localhost:3001  (back-office)
pnpm typecheck    # → typecheck all packages
pnpm build        # → production build both apps
```

### Design language

- **Apple-inspired**: clean, restrained, spacious. Primary accent **`#007AFF`** for all CTAs, active states, and focus rings.
- **System font stack** (`-apple-system, SF Pro Text, SF Pro Display, Inter, system-ui, sans-serif`) so the apps feel native on macOS/iOS and clean elsewhere.
- **Mobile-first**: every primitive verified down to 320px, 44px minimum tap targets, safe-area aware bottom nav.
- **Dark mode** via `class="dark"` on `<html>`.
- French UI copy by default (the cahier des charges targets FR / Algeria).

### Repo layer

Each app has a `lib/repos/index.ts` that exports the active repo per domain
(`jobRepo`, `userRepo`, `sourceRepo`, `activityRepo`, `adminRepo`,
`notificationRepo`). It picks between the live Supabase implementation
(`*.real.ts`, the default) and the seeded `@jobmarket/mock` fallback based on
per-repo env flags:

```bash
# .env.local — flip a specific repo back to fixtures for offline dev
NEXT_PUBLIC_USE_MOCK_JOBS=true
NEXT_PUBLIC_USE_MOCK_USER=true
NEXT_PUBLIC_USE_MOCK_SOURCES=true
# …USERS, ACTIVITY, ADMIN, NOTIFICATIONS
```

The flags are gated on `NODE_ENV !== 'production'` so a stray `true` in a prod
build is statically eliminated at `next build` — production always reads the
real backend. `@jobmarket/types` re-exports `CanonicalJob` / `StoredJob`
straight from `src/types.ts`, so real repos, mock repos, and the ingestion
pipeline all share one canonical shape.

# SECURITY.md

> **Purpose.** This is the standing guide for every security session on JobMarket.
> It records what is *believed secured* (with where to verify it), what is *still
> open* (with who owns it), and a session log. Start each session by reading this
> file; end it by updating the relevant checkboxes and appending to the log.
>
> **Legend:** ✅ done & verified · ⚠️ partial / needs validation · ⬜ open · 🔒 out of this session's scope
>
> Last updated: **2026-07-15** · Scope of last pass: full-project audit — live-DB runtime verification (15 SQL checks against 0001–0036), 9 code-side app-layer fixes, security regression-test harness (`*.security.test.ts` × 6 files, 50 assertions).

---

## 0. Threat model — read this first

The single most important architectural fact for reasoning about this app:

> **The browser talks to Supabase PostgREST directly, using the public `anon` key.**
> Every `apps/*/lib/repos/*.real.ts` call is a request the user's browser makes
> straight to `https://<ref>.supabase.co`.

Consequences that shape every finding:

- **The real security boundary is server-side: RLS + PostgREST config + `SECURITY DEFINER` RPCs.** Client-side validation (`escapeOrToken`, `safeNumberLiteral`, `pageSize` clamps, allow-listed update columns) is **defense-in-depth only** — a determined user bypasses the repo and crafts raw PostgREST requests with the anon key.
- **A CDN/WAF in front of the Next apps does *not* protect the data path** — the browser hits `*.supabase.co`, a different origin. Bounding reads/writes lives in Supabase settings, not the edge. (See §4.)
- **The pipeline holds the `service_role` key** and must never ship it to any client bundle. It runs off-DB (GitHub Actions).

Trust levels: `anon` (public, in the browser) < `authenticated` (a logged-in user) < `admin` (a `profiles.role='admin'` user) < `service_role` (pipeline + the 2 Node route handlers only).

**Further reading** (understand the system before securing it):
- [ARCHITECTURE.md](ARCHITECTURE.md) — the canonical design doc for the **data & job pipeline**: snapshot+reconcile flow, the `SourceFetcher`/`JobStore` seams, complete-set vs windowed sources, the canonical schema contract, and the DB/security model (§ Database & security). Read this to know *how data moves* before judging where it can be attacked.
- [CLAUDE.md](CLAUDE.md) — repo shape, package-manager split, and the security invariants baked into the pipeline (lifecycle fields, `stripHtml` is not a sanitizer, service-role-only writes).

---

## 1. Secured — application layer

| Area | Status | Where to verify |
|---|---|---|
| PostgREST injection in `.or()`/`.ilike()` filters | ✅ | `escapeOrToken`/`safeNumberLiteral` in `apps/*/lib/repos/_postgrest.ts`, applied at every interpolation site in `jobRepo`/`userRepo`/`activityRepo`. `.textSearch(...,{type:'websearch'})` compiles to a value, not grammar. `.in()` values come from allow-listed vocab (`filters-url.ts`). |
| Mass assignment on profile writes | ✅ | `apps/*/lib/repos/userRepo.real.ts` `update()` builds the patch key-by-key: only `full_name, whatsapp_number, preferred_locations, notify_email, notify_whatsapp, domain_id`. `role`/`status`/`id`/`email` are never client-settable. |
| Secret partitioning | ✅ | `SUPABASE_SERVICE_ROLE_KEY` appears only in `apps/web/app/api/account/delete/route.ts` + `apps/admin/app/api/users/[id]/status/route.ts` (both `runtime='nodejs'`, `dynamic='force-dynamic'`). Client/server/middleware Supabase factories use the anon key only. No secret in any `NEXT_PUBLIC_*`. |
| Admin-panel gating | ✅ | Server-enforced in `apps/admin/middleware.ts` (`role!=='admin'` → redirect). The client `adminAuthRepo` check is UX only. |
| Suspend / instant-revoke flow | ✅ | `set_user_status` RPC (`is_admin()` + self-target block) paired with service-role `auth.admin.signOut()`; middleware re-checks `profiles.status` (30s cache). |
| Rate limiting on privileged POST routes | ⚠️ | In-memory token bucket in both Node route handlers (account-delete: 3/60s; user-status: 20/60s). **Per-process only** — not shared across instances; fine for current single-instance, revisit with Redis if scaled. |
| Stored XSS via `source_url` (apply link) | ✅ | `safeExternalUrl()` (http/https-only) in `apps/*/app/**/_lib/format.ts`, applied at all 6 `href`/`window.open` sinks. Backed by schema coercion (see §2). |
| Open redirect on `/auth/callback` + login `next` | ✅ | Relative-path guard (`/`, not `//` or `/\`) in both `auth/callback/route.ts` and `login/page.tsx`. |
| Mock repos reachable in production | ✅ | All `NEXT_PUBLIC_USE_MOCK_*` gated on `NODE_ENV!=='production'` (build-time eliminated) in `apps/*/lib/{auth,repos}/index.ts`. The mock auth repo accepts any credentials — this guard prevents a stray flag from becoming an auth bypass. |
| Input bounds on profile writes | ✅ | `sanitizeFullName` (≤120), `sanitizePhoneE164` (E.164), `sanitizeLocations` (≤50×≤120c) in `apps/web/lib/repos/userRepo.real.ts`. `update()` also asserts `id===session.uid`. |
| `pageSize` DoS on reusable repo seam | ⚠️ | Clamped 1–100 in `apps/web/lib/repos/jobRepo.real.ts`. Defense-in-depth only — see §4 (Supabase Max rows is the real bound). |
| Security response headers + CSP | ⚠️ | `headers()` in both `next.config.mjs`: CSP (`frame-ancestors 'none'`, Supabase-aware `connect-src`), HSTS, `nosniff`, Referrer-Policy, Permissions-Policy. **Enforcing but `script-src 'unsafe-inline'`** (Next + theme inline scripts) — validate against the running app; nonce-based `script-src` is the hardening follow-up. |
| XSS in title/company/description | ✅ | Rendered as React text children (auto-escaped); description via `paragraphsFromDescription` (text split). The only `dangerouslySetInnerHTML` is the static theme-hydration script. |
| User enumeration on login | ✅ | 2026-07-15: raw Supabase errors no longer surface in the login toast — one generic "Identifiants invalides" for every failure (`apps/web/app/login/page.tsx`). Signup already funneled through `/check-email` for the enum-safe cases. Password reset already generic. |
| Avatar `<img src>` scheme allow-list | ✅ | 2026-07-15: `safeAvatarSrc()` (`packages/ui/src/components/avatar-src.ts`) gates to `https:` + `data:image/…` only. Blocks `http:` (mixed content / tracking pixel), non-image `data:`, `javascript:`, `file:`, `vbscript:`, etc. Applied by `Avatar` before the `<img src>` sink. |
| Source-compliance `rel="nofollow"` on apply links | ✅ | 2026-07-15: `externalLinkRel(source_name)` (`apps/web/app/(app)/_lib/format.ts`) emits `noopener noreferrer nofollow` for every source, `noopener noreferrer` (dofollow) for `remoteok` per their ToS. Applied at both `<a href>` outlets on `/jobs/[id]`. |
| Admin userRepo location cap | ✅ | 2026-07-15: `sanitizeLocations()` mirrored into `apps/admin/lib/repos/userRepo.real.ts` (50-item / 120-char cap + dedupe) so an admin editing their own profile row hits the same clamps the web app enforces. |
| Admin role-change audit tag | ✅ | 2026-07-15: `adminRepo.setRole` now passes `{ source: 'admin.adminRepo.setRole' }` as `p_metadata` so `admin_audit_log` rows record where the change originated. IP/UA are not attachable from the browser — accepted (route via Node handler if IP/UA parity with suspensions matters later). |
| CSP nonce path pinned to dynamic rendering | ✅ | 2026-07-15: `export const dynamic = 'force-dynamic'` added to `apps/web/app/layout.tsx`, mirroring `apps/admin/app/layout.tsx` (see session log 2026-07-10). Belt-and-suspenders — the web layout was implicitly dynamic via `headers()`, but a future refactor removing that call would silently break the nonce; explicit pin. |
| Security regression tests | ✅ | 2026-07-15: 6 new `*.security.test.ts` files (50 assertions) covering `source_url` zod coercion, `escapeOrToken`/`safeNumberLiteral`/`capLen`/`capList`, `safeExternalUrl`/`externalLinkRel`, `sameOrigin`, `safeAvatarSrc`, `FILTER_LIMITS` parity. Vitest include glob extended to `apps/**/*.security.test.ts` + `packages/**/*.security.test.ts`. |

---

## 2. Secured — data / job pipeline (`src/`)

> Pipeline design & data flow: **[ARCHITECTURE.md](ARCHITECTURE.md)** (snapshot+reconcile, the `SourceFetcher`/`JobStore` seams, §4b eligibility). Read it to know what each stage trusts.

| Area | Status | Where to verify |
|---|---|---|
| Secrets never logged, headers/body only | ✅ | `config.ts` reads env; keys attached only in request headers/body (`store/SupabaseJobStore` RPCs, `notify/email.ts`). No active source authenticates at all — every one reads a public API. |
| `HttpError` credential-in-logs leak | ✅ | Fixed — message uses query-stripped `shortUrl()` (`src/util/http.ts`). The defense is retained even though no current source puts credentials in a query string (Adzuna, which did, was deleted 2026-07-14). |
| zod-before-write | ✅ | `runSource.ts` `CanonicalJobSchema.safeParse` on every job; invalid dropped; `parsed.data` (not raw) is stored. No `as any`/`@ts-ignore` in `src/`. |
| `source_url` scheme + field-size hardening | ✅ | `src/types.ts`: `source_url` transform coerces non-`http(s)` → `null` (keeps the job, drops the link); `.max()` caps on `title`/`company`/`description`/`category`/`source_external_id`/`source_url`. |
| Injection into the store | ✅ | All DB access via `client.rpc(fn, params)` with hardcoded `fn` names + JSON params (no SQL/URL/header string-building). |
| Email HTML/header injection | ✅ | `esc()` HTML-escapes all third-party text; `safeUrl()` gates links to `^https://`; Resend called with a JSON body (no SMTP-header injection). |
| Command/eval/path-traversal | ✅ | No `child_process`/`eval`/`vm` in `src/`. Local store keys are sha1 hex; `fs` paths are config-derived. |
| ReDoS | ✅ | Salary parser + HTML stripper regexes are linear/anchored on bounded fields. |
| CI supply chain | ✅ | `.github/workflows/*` use `schedule`/`workflow_dispatch` only (no `pull_request_target`), secrets via `env`, no `${{ github.event }}` interpolation, `--frozen-lockfile`. |

---

## 3. Open — code (we own these)

- ⬜ **Nonce-based `script-src`** — remove `'unsafe-inline'` from the CSP so it actually blocks inline/`javascript:` XSS (requires a nonce injected via middleware). Today CSP is hardening, not an XSS backstop.
- ✅ **CSRF/Origin check on state-changing POST routes** (`account/delete`, `users/[id]/status`) — `sameOrigin()` guard in `apps/web/lib/rate-limit.ts` applied at both handlers, plus `checkBodySize()` cap. Locked in with a regression test (`apps/web/lib/rate-limit.security.test.ts`, 2026-07-15).
- ✅ **User enumeration on login** — closed 2026-07-15; see §1.
- ⬜ **Clamp `pageSize`/validate ids in the *other* repos** (admin `userRepo.list`, `notificationRepo.list`) for consistency. **Partially closed 2026-07-15:** admin `userRepo.update` now mirrors the web app's `sanitizeLocations`; list-side `pageSize` clamps still to do.
- ✅ **Avatar `<img src>` scheme allow-list** — closed 2026-07-15; see §1.
- ⬜ **Pipeline SSRF hardening** (low) — fetchers follow redirects with no post-redirect host re-validation; pin/allow-list the JobBank download host. Blind SSRF only; hosts are hardcoded HTTPS today.
- ✅ **`rel="nofollow"` policy with RemoteOK exception** — closed 2026-07-15; see §1.
- ✅ **Security regression tests** — closed 2026-07-15; see §1. Coverage: `source_url` zod coercion, `escapeOrToken`, `safeNumberLiteral`, `capLen`/`capList`, `safeExternalUrl`, `externalLinkRel`, `sameOrigin`, `safeAvatarSrc`, `FILTER_LIMITS` parity between web/admin. Redirect-guard test (`safeNext`) still to do — trivial follow-up.
- ⬜ **CSP `report-uri`** — CSP is enforcing but blind. A real XSS or misconfig would be silently blocked with nothing in logs. Cheapest fix: `/api/csp-report` route that logs to stdout. TODO markers left in both middleware CSP builders 2026-07-15.
- ⬜ **Rate limit is per-process** — intentional for single-instance deploy (documented in `apps/web/lib/rate-limit.ts`). Swap to `@upstash/ratelimit` + Upstash Redis / Vercel KV when we scale horizontally. Signature stays identical; one-file migration.
- ✅ **[RLS review F1 · Medium] Stale pre-audit RPC overloads bypass `admin_audit_log`** — `set_user_role(uuid,text)` (0018) and `set_user_status(uuid,text)` (0027) were never dropped when `0028` added audited 3-arg versions; both remained `GRANT`ed to `authenticated` and mutated with **no audit row**, and the app called the un-audited 2-arg path (`adminRepo.real.ts:32`, `status/route.ts:148` rollback). **Fixed & applied 2026-07-03:** `migrations/0032` dropped the 2-arg overloads — verified live, only the `(uuid,text,jsonb)` audited overload of each remains; the app's 2-arg calls now resolve to it (empty metadata) and audit.
- ✅ **[RLS review F2 · Low] Suspended admin keeps write powers ≤ JWT TTL** — `is_admin()` checks role only, not status; `0029` gated user RPCs on `status='active'` but not the admin RPCs. **Fixed & applied 2026-07-03:** `migrations/0032` added the `status_of(auth.uid())='active'` gate to both `set_user_role`/`set_user_status`.
- ⬜ **[RLS review F3 · Low, won't-fix-as-is] `profiles.email` not pinned in UPDATE `WITH CHECK`** — role/status are pinned (0014/0027), email is not, so a raw PostgREST UPDATE can rewrite one's **own** notification email (redirect own digest / desync from `auth.users`). App patch never sends `email` (defense-in-depth holds). **Deliberately not fixed** in 0032: a definer `email_of()` helper (required for the policy to evaluate) would leak any user's email by UUID — worse than the hole. If ever closed, use a fail-closed bare subquery. Owner: **code** (low priority).

## 4. Open — infra / Supabase dashboard (user owns these)

- ✅ **RLS / SQL-policy review** — done 2026-07-03 over migrations `0001`–`0031`. **Confirmed sound:** `jobs` reads gated to `status='active' AND audience_verdict<>'ineligible'` (0028) with no write grant to anon/auth; per-user `profiles`/`saved_jobs`/`notifications` scoped to `auth.uid()` (admins read all where intended); `profiles.role`+`status` pinned in `WITH CHECK` via `role_of()`/`status_of()` (0014/0027); `worker_state` deny-all RLS (0014); `admin_audit_log`/`ingestion_runs` admin-read-only; every `SECURITY DEFINER` RPC pins `search_path=public`, is `REVOKE`d from public, and is granted only to its intended role; user-facing RPCs derive identity from `auth.uid()` (no user_id-param mutation); `set_user_role`/`set_user_status` are `is_admin()`-gated (status self-target blocked). **Findings → §3:** F1 (Medium, audit bypass via stale overloads) + F2 (Low, suspended-admin writes) fixed by `migrations/0032`; F3 (Low, email pin) informational/won't-fix. Note (accepted): `role_of()`/`status_of()` granted to `authenticated` disclose any user's role/status by UUID — required for RLS policy evaluation, low sensitivity. Recommend also verifying `CREATE ON SCHEMA public` is revoked from `anon`/`authenticated` (belt-and-suspenders vs. definer object-shadowing; all defs already schema-qualify + pin search_path).
- ✅ **Supabase "Max rows"** — set to `1000` (confirmed 2026-07-03). Bounds a direct anon PostgREST read payload (the *real* per-request DoS boundary; client `pageSize` clamps don't bind a raw request). Note: caps payload per request, not row enumeration via `Range`/offset — that's RLS's job.
- ✅ **anon/authenticated `statement_timeout`** — verified 2026-07-03: `anon`=3s, `authenticated`=8s (Supabase defaults, correct shape — untrusted role tighter). Stops a hostile expensive query holding a connection.
- ✅ **Server-side password policy** — min length set to `8` in Supabase Auth (2026-07-03), matching the client floor (`signup`/`reset-password` `< 8` + strength ≥ 2 to submit). Email OTP length set to `8`. Follow-up (optional): enable leaked-password protection (HIBP) in Attack Protection.
- ⬜ **Auth cookie flags** — verify Supabase SSR cookies are `Secure` + appropriate `SameSite` in production.
- ✅ **Supabase API rate limits** — auth rate limits configured (2026-07-03). REST/PostgREST has no per-endpoint dashboard knob; that origin is bounded by Max rows + `statement_timeout` + RLS instead.
- ✅ **[RLS review, Low/latent] Over-broad default table grants** — Supabase's default `alter default privileges` left `TRUNCATE, TRIGGER, REFERENCES` granted to `anon`/`authenticated` on every DML table (`jobs`, `profiles`, `saved_jobs`, `notifications`, `domains`). RLS-gated `SELECT/INSERT/UPDATE/DELETE` are correctly scoped (anon has **zero DML**); `TRUNCATE` bypasses RLS but is **not reachable via PostgREST** (no DDL/TRUNCATE verb, no direct SQL for these roles), so latent only. **Fixed & applied 2026-07-03:** `migrations/0033` revoked `TRUNCATE/TRIGGER/REFERENCES` from both browser roles on the five DML tables. Future tables re-inherit the default — revoke in their own migration (as 0012/0028 do).
- ✅ **[RLS review, Low] `CREATE ON SCHEMA public` revoked from `anon`/`authenticated`** — **Fixed & applied 2026-07-03:** `migrations/0033` revoked `CREATE ON SCHEMA public` from both browser roles, backing the `search_path=public` pinning on every DEFINER function (blocks object-shadowing).
- ⚠️ **[Runtime verification 2026-07-15, F4 · Low] `handle_new_user()` publicly executable.** Ran 15 SQL checks against the live DB (0001–0036). Every RLS/policy/grant matches the migrations, WITH one exception: `public.handle_new_user()` (the auth-trigger from `0002`) had `proacl = NULL` (Postgres default = `PUBLIC` EXECUTE). Low blast radius (called outside a trigger context, `NEW` is undefined and it raises), but tidy and free to close. **Action:** run `revoke execute on function public.handle_new_user() from public;` — trigger continues to fire because triggers use owner privileges, not caller privileges. **Status: awaiting one-line apply** (queued alongside the cron cleanup below).
- ⚠️ **[Runtime verification 2026-07-15, non-security] Duplicate pg_cron job.** `cron.job` returned two jobs both running `prune_expired_jobs(30)`: `prune-expired-jobs-nightly` at `17 3 * * *` (from `0006`, correct) and an untracked `nightly-prune-expired-jobs` at `0 2 * * *`. Not a security hole — wasted cycles + duplicated `job_run_details` rows. **Action:** `select cron.unschedule('nightly-prune-expired-jobs');` — status: awaiting one-line apply.
- ℹ️ **[Runtime verification 2026-07-15, non-issue] `rls_auto_enable()` publicly executable — inert.** Not in this repo's migrations; Supabase-managed event trigger that auto-enables RLS on any `CREATE TABLE` in `public`. `RETURNS event_trigger` makes direct calls impossible (`ERROR 0A000: trigger functions can only be called as triggers`, verified live). The default-public grant is cosmetic. **Do not drop** — removing it disables the RLS-auto-enable safety net for future tables.
- ⬜ **Cloudflare (free) in front of web/admin** — L3/L4 volumetric protection + a rate-limit rule. Note: edge only; does not protect the direct-to-Supabase data path.
- ⬜ **`chmod 600 .env`** — currently `644` (world-readable on the dev box). `.env` is correctly gitignored and never committed.
- ⬜ **Revoke, don't rotate, the Adzuna + France Travail credentials at the provider.** These were the only secrets plausibly printed to a CI log before the `HttpError` fix. Both sources were **deleted from the codebase 2026-07-14**, so the keys are now unused here — but deleting our code does not invalidate a credential that still exists on Adzuna's / francetravail.io's side. Delete the apps in those developer consoles to close it out. Low probability of exposure (both were dormant), low effort to be certain.

---

## 5. Session log

### 2026-07-10 — admin CSP broke hydration on Vercel (nonce fix)
- **Symptom:** admin app on Vercel stuck at "chargement"; console: inline script
  blocked by `script-src 'self'`. Root cause: admin set a **static** CSP in
  `next.config.mjs` on the (wrong) assumption it has "no inline scripts" — but
  Next.js App Router injects inline bootstrap/streaming `<script>`s
  (`self.__next_f.push(...)`) that a static `script-src 'self'` blocks outright.
- **Fix (admin):** two parts, both required.
  1. Moved CSP to per-request middleware with a Web-Crypto nonce
     (`buildCsp`/`generateNonce` in `apps/admin/lib/supabase/middleware.ts`),
     matching the web app. The nonce'd CSP is set on the **request** header (Next
     reads `req.headers['content-security-policy']` via `getScriptNonceFromHeader`
     to nonce its own framework scripts) **and** the response header (browser
     enforcement), and is copied onto every redirect. Removed the static CSP from
     `next.config.mjs` (other static headers stay). Admin keeps its stricter
     `frame-ancestors 'none'` + `X-Frame-Options: DENY`.
  2. `export const dynamic = 'force-dynamic'` in `apps/admin/app/layout.tsx`.
     **This was the actual blocker:** the middleware CSP alone did nothing because
     admin's pages were statically prerendered (`○`) — the HTML, with un-nonced
     scripts, is baked at build time, so a per-request nonce can never reach it.
     Next only stamps the nonce while *dynamically* rendering. The web app is
     already dynamic because its layout calls `headers()`; admin's did not, so its
     routes stayed static. Forcing dynamic (correct anyway for a session-gated
     back-office) makes every route pick up the per-request nonce.
- **Fix (web — latent form of the same bug):** web already minted a nonce but
  only put it on the response CSP + `x-nonce`, **not** the request CSP header —
  so Next never nonced its framework scripts. With `'strict-dynamic'` (which makes
  CSP3 browsers ignore `'self'`/`'unsafe-inline'`) those scripts would be blocked
  too. Now also set on the request header.
- **Security posture: unchanged/strengthened.** No directive was loosened;
  `'unsafe-inline'` remains only as a pre-CSP3 fallback that modern browsers drop
  in the presence of the nonce + `'strict-dynamic'`.
- **Verified at runtime (`next start`, not just build):** admin `/login` serves
  17/17 `<script>`s carrying the response's nonce (0 un-nonced inline scripts);
  the nonce is unique per request; the unauth `307 → /login` redirect carries the
  CSP. Web `/` serves 20/20 nonced scripts. `pnpm typecheck` clean; both apps
  `pnpm build` succeed.

### 2026-07-02 — notify matcher over-broad fix (migration `0031`)
- Fixed over-broad job→user matching in the email digest: curated per-domain
  keyword lists (dropped bare cross-domain tokens) + `plainto_tsquery` →
  `phraseto_tsquery` in `match_new_jobs`. Pure `CREATE OR REPLACE FUNCTION` + an
  idempotent `domains` `UPDATE`.
- **Security surface: unchanged.** No schema/RLS/policy/table change; nothing added
  to `jobs`. `match_new_jobs` keeps `SECURITY DEFINER`, `stable`,
  `set search_path = public`, and the same signature; grants **re-applied** on the
  replace (`REVOKE ALL … FROM public; GRANT EXECUTE … TO service_role;`). No new
  RPC, no new grant, no new client-reachable surface.
- Note (observed, not changed): `service_role` has **no table-level `SELECT`** on
  `public.jobs` (this repo is RPC-pure by design) — the read-only diagnostic uses
  the **anon** key for `jobs`/`domains` reads and the service-role key only for
  the SECURITY DEFINER RPCs. It sends no email and touches no watermark.
- **Verified:** pipeline `tsc` clean; 66 vitest pass; diagnostic confirms 82%
  false-positive reduction on the live cohort.

### 2026-07-02 — app-layer + pipeline audit (RLS deferred)
- Parallel audit of pipeline, frontend XSS/rendering, and app/client input-validation/auth.
- **Fixed:** `source_url` stored XSS (6 sinks + schema coercion); security headers/CSP on both apps; open redirect in both `/auth/callback` + login `/\` case; `USE_MOCK_*` production guard; `HttpError` credential-in-logs; web `userRepo.update` self-target check + `preferred_locations` bounds + `pageSize` clamp.
- **Verified:** pipeline `tsc` + 66 vitest pass; both apps `tsc` clean; no raw `source_url` sinks remain.
- **Deferred:** everything in §4, led by the RLS review.
- Memory: `security-audit-applayer`.

### 2026-07-03 — Supabase dashboard hardening (infra §4)
- **Max rows** confirmed `1000` (per-request anon-read payload bound).
- **`statement_timeout`** verified: `anon`=3s, `authenticated`=8s (Supabase defaults, correct shape) — no change.
- **Password policy** set server-side: min length `8` (matches client `signup`/`reset-password` floor + strength≥2-to-submit), email OTP length `8`. Leaked-password (HIBP) protection intentionally **left off for now**.
- **Auth rate limits** configured. REST/PostgREST has no per-endpoint dashboard knob — bounded by Max rows + statement_timeout + RLS.
- **No code change** — dashboard-only. Closed §4.2/§4.3/§4.5 (+ statement_timeout). Remaining infra: RLS review (§4.1, biggest), cookie flags (§4.4), Cloudflare (§4.6), `chmod 600 .env` (§4.7), rotate CI-logged secret (§4.8).

### 2026-07-03 — RLS / SQL-policy review (§4.1, migration `0032`)
- Read migrations `0001`–`0031` in order and reconstructed the final live state of
  RLS, table grants, and every `SECURITY DEFINER` RPC. Verified the six claimed
  invariants (jobs active-only reads; per-user table scoping; `profiles.role`/`status`
  pinned in `WITH CHECK`; `worker_state` deny-all; every DEFINER RPC's
  search_path/revoke/grant/internal-auth; table GRANTs scoped to SELECT for browser
  roles). **All six hold.**
- **Found & fixing (migration `0032_rls_audit_overload_hardening.sql`):**
  - **F1 (Medium):** `0028` added audited 3-arg `set_user_role`/`set_user_status`
    but never dropped the 2-arg `0018`/`0027` overloads — both still granted to
    `authenticated`, both mutate with no `admin_audit_log` row. The app calls the
    2-arg (un-audited) path for role changes (`adminRepo.real.ts:32`) and
    reactivation rollback (`status/route.ts:148`), so those mutations are currently
    untraceable — defeating the control `0028` exists for. Fix drops the overloads;
    calls fall through to the audited 3-arg (no app change).
  - **F2 (Low):** `is_admin()` ignores status, and `0029`'s `status='active'` write
    gate was never applied to the admin RPCs, so a suspended admin retains
    promote/suspend power for ≤ JWT TTL (~1h post-signOut). Fix adds the gate to both.
- **Not fixed (informational):** F3 — `profiles.email` unpinned in the UPDATE
  `WITH CHECK` (user can redirect own digest via raw PostgREST); deliberately left
  because the definer helper a policy pin would need leaks email-by-UUID. Accepted:
  `role_of()`/`status_of()` disclose role/status by UUID (needed for policy eval,
  low sensitivity).
- **Applied 2026-07-03:** migration `0032` run against the live DB after review;
  verification query confirms only the audited 3-arg overloads of
  `set_user_role`/`set_user_status` remain (F1 + F2 closed). All other invariants
  confirmed live via the grant/policy/search_path/RLS dumps.
- **No app or pipeline code changed.** `0032` is forward-only, drops nothing the app
  depends on (2-arg calls resolve to the 3-arg after the drop).
- Memory: `security-rls-review`.

### 2026-07-03 — revoke latent default grants (migration `0033`)
- Follow-up to the RLS review's two §4 hardening items. Applied `migrations/0033`
  to the live DB: revoked `TRUNCATE, TRIGGER, REFERENCES` from `anon`/`authenticated`
  on the five DML tables (`jobs`, `domains`, `profiles`, `saved_jobs`,
  `notifications`), and revoked `CREATE ON SCHEMA public` from both browser roles.
- **Latent-only, now closed.** None of the revoked privileges were reachable via
  PostgREST (no TRUNCATE/DDL verb; the browser roles have no direct SQL), but they
  bypass RLS by nature — removing them shrinks the surface and defuses any future
  dynamic-SQL path. The `CREATE` revoke backs the `search_path=public` pinning on
  every SECURITY DEFINER function against object-shadowing.
- **No behaviour change:** the RLS-gated `SELECT/INSERT/UPDATE/DELETE` grants
  (0005/0010) the app depends on are untouched. Migration is idempotent.
- All §4.1 RLS-review items now closed; remaining §4 = auth cookie flags,
  Cloudflare, `chmod 600 .env`, rotate any CI-logged secret.

### 2026-07-15 — full-project audit: live-DB verification + code-side hardening pass

- **Method.** Read every migration (`0001`–`0036`) end-to-end, then reconstructed the final RLS / grants / DEFINER-RPC state from a full `pg_catalog` dump against the LIVE DB (15 SQL checks: `pg_class.relrowsecurity`, `pg_policies`, `pg_proc` with `prosecdef`/`proconfig`/`proacl`, `information_schema.role_table_grants`, `has_function_privilege`, `has_schema_privilege`, `pg_roles.rolconfig`, `cron.job`, FK cascade, trigger enable). Confirmed the six invariants §2 depends on hold LIVE, not just on paper. Read the full app + pipeline surface too — every `apps/**/repos/*.real.ts`, both middlewares, both Route Handlers, both `next.config.mjs`, and the `src/util/http.ts` + `src/notify/email.ts` + `src/store/SupabaseJobStore.ts` chain — to catch drift between what the migrations claim and what the code depends on.

- **Live-DB verdict.** The DB matches the migrations exactly, with three findings surfaced by the SQL checks:
  - **F4 (Low): `handle_new_user()` was `proacl = NULL`** (default = public execute). Trigger function; blast radius is bounded (calling it directly raises because `NEW` is undefined outside trigger context), but the grant should be tidied. **Fix queued:** `revoke execute on function public.handle_new_user() from public;`
  - **Non-security: duplicate pg_cron job.** `nightly-prune-expired-jobs` at `0 2 * * *` running the same `prune_expired_jobs(30)` as `prune-expired-jobs-nightly` at `17 3 * * *` from `0006`. Cleanup queued: `select cron.unschedule('nightly-prune-expired-jobs');`
  - **Non-issue: `rls_auto_enable()` publicly executable.** Supabase-managed event trigger — `RETURNS event_trigger` makes direct calls impossible (`ERROR 0A000`, verified live). The default-public grant is inert. Do not drop.
  Both dashboard-side infra items from the 2026-07-03 pass re-verified: `Max rows` still bounds anon PostgREST payloads, `anon`/`authenticated` still have 3s/8s `statement_timeout`.

- **App-side fixes applied.** Nine items from the audit's "Flagged" list closed in a single pass. All changes stay behind existing seams — no new dependencies, no route added, no schema change:
  1. **Login enumeration.** `apps/web/app/login/page.tsx` no longer surfaces raw Supabase error messages ("Email not confirmed", "Invalid login credentials") — one generic French toast for every failure, raw message logged only in dev.
  2. **Admin location cap.** `apps/admin/lib/repos/userRepo.real.ts` mirrors the web app's `sanitizeLocations` (50-item / 120-char / dedupe) at the `preferred_locations` write site.
  3. **Role-change audit tag.** `apps/admin/lib/repos/adminRepo.real.ts` `setRole` now passes `{ source: 'admin.adminRepo.setRole' }` as `p_metadata` so `admin_audit_log` records the origin. IP/UA remain unavailable from the browser — accepted; a Node handler mirroring `/api/users/[id]/status` is the next step if IP/UA parity ever matters.
  4. **Avatar scheme allow-list.** `safeAvatarSrc()` extracted into `packages/ui/src/components/avatar-src.ts` (gates to `https:` + `data:image/…`, blocks `http:`, `javascript:`, non-image `data:`, `file:`, `vbscript:`, ftp:, etc.). `Avatar` runs every `src` through it before the `<img>` sink.
  5. **`rel="nofollow"` source-compliance.** `externalLinkRel(source_name)` helper in `apps/web/app/(app)/_lib/format.ts` — emits `noopener noreferrer nofollow` for every source, drops `nofollow` for `remoteok` (their ToS requires dofollow). Applied at both `<a href>` outlets on `/jobs/[id]`.
  6. **CSP `report-uri`.** Not wired — TODO markers left in both middleware CSP builders (`apps/web/lib/supabase/middleware.ts`, `apps/admin/lib/supabase/middleware.ts`) documenting the future `/api/csp-report` route. CSP stays enforcing but blind for now.
  7. **Rate-limit docstring.** `apps/web/lib/rate-limit.ts` docstring expanded — state model, why per-process is correct for the current single-instance deploy, `@upstash/ratelimit` migration plan when horizontal scaling lands. Admin copy points at it.
  8. **Regression tests.** 6 new `*.security.test.ts` files (50 assertions) colocated with helpers: `src/types.security.test.ts` (source_url zod), `apps/web/lib/repos/_postgrest.security.test.ts` + admin mirror, `apps/web/app/(app)/_lib/format.security.test.ts` (safeExternalUrl + externalLinkRel), `apps/web/lib/rate-limit.security.test.ts` (sameOrigin), `packages/ui/src/components/avatar.security.test.ts`. `vitest.config.ts` include glob extended to `apps/**/*.security.test.ts` + `packages/**/*.security.test.ts`.
  9. **CSP nonce path pinned.** `export const dynamic = 'force-dynamic'` added to `apps/web/app/layout.tsx` (belt-and-suspenders, mirrors admin). The web layout was already implicitly dynamic via `headers()`, but a future refactor removing that call would silently break the nonce path (same class of bug as the 2026-07-10 admin incident).

- **Verified:** `npm run typecheck:pipeline` clean; `pnpm typecheck` clean on all 5 workspace packages; `npx vitest run` → 184/184 pass (including the 50 new security-regression tests). Note: the pre-existing `src/sources/himalayas/client.test.ts` budget-check test is wall-clock flaky under parallel load — reproduced on pristine `master` without any of this session's changes. Fix is a clock-inject in a follow-up; unrelated to security.

- **NOT changed this session.** CSP `report-uri` (deferred, TODO marker only), per-process rate limit (deferred, docs only), pipeline SSRF hardening, list-side `pageSize` clamps in admin `userRepo.list` / `notificationRepo.list`, `profiles.email` `WITH CHECK` pin (accepted per F3 rationale).

- **User to apply (one-off SQL, live DB):**
  ```sql
  revoke execute on function public.handle_new_user() from public;
  select cron.unschedule('nightly-prune-expired-jobs');
  ```

### 2026-08-10 — sponsored-destination gate (migration `0037`), serving-set scope change

- **What changed and why it is a security-relevant change.** The visa-sponsored
  (relocation) route is now bounded to `AUDIENCE_SPONSOR_COUNTRIES`
  (CA/FR/IT/BE/AU/ES) — see ARCHITECTURE.md §4d. This is a **change to which rows
  the database will hand to an anonymous reader**, so it belongs in this log even
  though it fixes no vulnerability.

- **Enforcement is at the database, not the UI.** The constraint is expressed as
  `audience_verdict`, which is already the predicate in RLS (`0028`), the partial
  index (`0015`), the ingest gate, and the notify matcher (`0021`). Nothing new
  was granted, no policy was rewritten, no column was added, and the RLS predicate
  `status = 'active' and audience_verdict <> 'ineligible'` is **unchanged**. A
  UI-side country filter was explicitly rejected: the board ships the anon key to
  the browser and PostgREST is public, so a filter outside RLS is cosmetic.

- **Mirror verified, not asserted.** The decision rule exists in TS (canonical)
  and SQL (`0037`). An **80,000-case differential test** across the full input
  matrix ran both implementations against each other on a scratch Postgres 18 —
  **0 mismatches**. It caught one real divergence before it shipped: TS treated
  `country: ''` as a country while SQL's `nullif(btrim(…),'')` treated it as NULL;
  both now trim. The old 9-arg `audience_verdict_of` is **dropped**, not left as
  an overload — a surviving signature would silently answer with the pre-gate rule.

- **Destructive-parameter guards.** `recompute_audience_verdict` now RAISES
  `22023` on a NULL/empty destination list (an empty list would mark *every*
  sponsored row ineligible), following the `expire_stale_jobs(p_days < 1)`
  precedent from `0013`. `config.ts` mirrors it: `requireIso2List` crashes the
  process at startup on an empty or non-ISO-2 `AUDIENCE_SPONSOR_COUNTRIES`.
  ⚠ **Overstated — corrected 2026-08-15 (`0038`).** `requireIso2List` does check
  ISO-2 shape; the SQL guard checked *emptiness only*, so `'{NULL}'` and a
  lower-case list both passed it into the exact outcome it existed to prevent.
  The two only genuinely mirror each other as of `0038`.

- **Data-loss avoidance (the main risk in this change).** The gate makes ~2,700
  stored rows `ineligible`. With `INGEST_ELIGIBILITY_FILTER=on` those are dropped
  **before** the write and are unrecoverable by `recompute_audience_verdict` —
  they were never stored. The flag is therefore parked **`off`** in
  `.github/workflows/fetch-jobs.yml` and `.env.example` for the rollout, so the
  serving set stays fully recomputable while the verdicts are validated. Backlog
  cleanup (`purge:ineligible`) is deliberately **not** part of the rollout.
  Resolver ambiguity is likewise biased toward `unknown` (kept) over a confident
  wrong `ineligible` (deleted) — see `gazetteer.ts` design rule 4.

- **No new untrusted-input surface.** `src/location/` is a pure dictionary lookup
  over strings already ingested and already zod-validated; it performs exact
  lookups on folded keys (never substring, never regex over source text) and is
  bounded (`MAX_PARTS`/`MAX_WORDS_PER_PART`/`MAX_WINDOW`) so a pathological label
  cannot drive quadratic work. Covered by a 500-word pathological-input test.

- **Verified:** `npx vitest run` → 261/261 pass; `npm run typecheck:pipeline`
  clean; `0037` applied cleanly to a scratch DB and the empty-list guard, the
  recompute, and the remote-untouched invariant all confirmed there.

- **NOT changed this session.** Migration `0037` is written but **not applied to
  the live DB** (user's call, and it must be applied in the order documented in
  §4d — recomputing before `jobs.country` is back-filled would mark every
  sponsored row ineligible). No cleanup/purge run. RLS, grants, and every
  security control from prior sessions untouched.

### 2026-08-15 — sponsored gate: remote-exemption was asserted, not enforced (availability fix)

- **The defect.** The `0037` gate shipped on the claim that remote listings are
  untouched **by construction** — "remote rows carry `visa='not_required'`, never
  `'sponsored'`". False. In `src/sources/arbeitnow/`, `visa` is derived from *which
  filtered view* returned the row while `is_remote` comes from the row's own
  `remote` flag; the two are independent, and `?visa_sponsorship=true` really does
  return `remote:true` rows (96 slugs live in both views on 2026-08-15). Those
  normalized to `sponsored` + `remote` + `worldwide:true` and were then judged by
  the employer's German office address → `ineligible`.

- **Why it belongs in this log.** Same reason the gate itself did: it changes which
  rows the DB hands an anonymous reader — here by **wrongly removing** them. It is
  an availability/data-loss bug, not a confidentiality one, and it was latent only
  because `INGEST_ELIGIBILITY_FILTER` is parked `off`; flipping that flag on would
  have **dropped fully-remote jobs before the write**, unrecoverable by
  `recompute_audience_verdict` (§4b "one-way lean").

- **Fixed in the canonical rule, not in the normalizer.** `evaluateEligibility`
  now skips the gate whenever `is_remote='remote'` (`requiresRelocation`), so the
  exemption holds for every source present and future rather than depending on
  each normalizer preserving an invariant. `hybrid`/`on_site`/unknown stay gated.

- **Enforced, not asserted (the actual lesson).** The old test passed only because
  it hand-built `elig({worldwide:true, visa:'not_required'})` — it never ran a real
  normalizer. Added: (1) a property test that neither gate input
  (`location.country`, `AUDIENCE_SPONSOR_COUNTRIES`) can move any remote row's
  verdict; (2) `sponsored-gate.contract.test.ts`, which drives **real normalizer
  output** through the rule, with a guard asserting the fixture corpus still
  *contains* a remote+sponsored row so the suite cannot pass vacuously. All four
  new tests were confirmed to fail against the pre-fix rule.

- **Mirror re-verified.** `0037`'s SQL branch got the matching
  `p_is_remote is distinct from 'remote'` guard, and the 80,000-case TS-vs-SQL
  differential was re-run on a scratch Postgres 18 — **0 mismatches**, with 5,049
  cases landing on the changed branch. Negative control: the pre-fix SQL body
  against the same cases yields **4,284** mismatches, so the harness does detect
  divergence. `0037` was also made genuinely re-runnable (it dropped only the
  *old* signatures, so a second run failed `create function` despite the header
  claiming idempotency) — verified by applying it twice.

- **Live DB untouched.** Confirmed `0037` is still **not applied** (probe: the
  12-arg `audience_verdict_of` does not exist; the `0020` 9-arg form is still
  live), so the fix lands before first application and no recompute or backfill is
  owed. `INGEST_ELIGIBILITY_FILTER` stays `off`. No RLS, grant, or policy change.

### 2026-08-15 — sponsored gate: guard checked emptiness, not shape (migration `0038`)

- **The defect (destructive, operator-reachable).** `0037`'s
  `recompute_audience_verdict` guard raises on a NULL/empty `p_sponsor_countries`
  because an empty destination list marks *every* sponsored row ineligible. It
  never checked the list's **shape**, and two non-empty lists reach the identical
  outcome: `'{NULL}'` (`array_length` = 1, so it passes; `job_country = any(...)`
  is then NULL and the `CASE` falls to `ELSE 'ineligible'`) and any lower-case
  list (`p_sponsor_countries` is the one input the function does **not**
  `upper()`, while `p_job_country` is). Reproduced on a scratch PG 18 cluster
  against `0037` as shipped: both calls flipped every non-remote sponsored row —
  including rows in FR and CA, *in* the destination list — to `ineligible`.

- **Why it mattered despite being unreachable from code.** `config.ts` cannot
  produce either value (`requireIso2List` + `upperList`), so the only path is a
  human typing the runbook call in the SQL editor — which is exactly the audience
  `0037` addressed with prose ("use the values that match `src/config.ts`
  EXACTLY"). That is the class of instruction the `expire_stale_jobs(p_days < 1)`
  precedent exists to replace. Recoverable (re-run with correct arguments
  re-derives verdicts from stored facts), but silent: with the RLS audience
  read-gate the whole relocation route simply stops being served.

- **The fix.** `0038` adds `assert_token_list()` and validates NULL elements and
  `^[A-Z]{2}$` shape, applied to `p_countries` and `p_regions` as well — a
  lower-case `p_countries` overlaps no job's uppercase `elig_countries` and lands
  the same route-wide `ineligible` from the same typo. `p_timezones` is
  deliberately unguarded (soft fallback, narrows nothing destructively).
  `collate "C"` pins `[A-Z]` to ASCII rather than to the cluster's collation.

- **Second defect, same class (latent).** `btrim(text)` strips U+0020 **only**;
  JS `.trim()` strips all of ECMA-262 WhiteSpace + LineTerminator. Measured both
  sides on the scratch cluster: **8 of 9 whitespace forms diverged** (tab, LF, CR,
  VT, FF, NBSP, BOM all `eligible` in TS / `ineligible` in SQL). An all-whitespace
  label diverges further — `unknown` in TS vs `ineligible` in SQL under
  `SPONSOR_ALLOW_UNRESOLVED_COUNTRY`. Not reachable through the pipeline
  (`resolveJobCountry` emits clean ISO-2 or null) but `jobs.country` was plain
  `text`, so any hand-written backfill or CSV import reintroduces it.

- **Closed at both ends.** `audience_verdict_of` now hands `btrim` the full JS
  whitespace set; `JobLocationSchema.country` is pinned to `/^[A-Z]{2}$/`-or-null
  so a dirty value is dropped per-job at validation instead of failing an upsert
  batch; `jobs_country_iso2_chk` (`NOT VALID`, added conditionally so a later
  `VALIDATE` survives a re-run) backstops non-pipeline writers.

- **Why the 80,000-case differential missed both.** It varied the *space*
  character and concluded whitespace was covered; it never generated a tab, and
  it exercised the predicate rather than the RPC's guard. Recorded in §4d as the
  generalisable lesson: when a differential finds a normalization bug, re-derive
  the whole equivalence class — the matrix will keep reporting 0 mismatches for
  the cases it does not generate.

- **Verified:** `npx vitest run` → **339/339** pass (18 new, covering all 25
  `.trim()` code points and the schema pin); `npm run typecheck:pipeline` clean.
  On scratch PG 18: 19/19 TS-vs-SQL whitespace parity (was 11/19), all ten guard
  cases raise `22023`, all thirteen `0037` spot-checks still hold, the CHECK
  rejects tab/lower/ISO-3/accented and accepts ISO-2/NULL, and `0038` re-applies
  cleanly without demoting a validated constraint. Every gazetteer value was
  confirmed to satisfy the new schema, so the pin cannot drop a resolvable job.

- **Live DB untouched.** `0037` and `0038` are both written and **not applied**.
  Apply order is unchanged (§4d) with `0038` immediately after `0037`.
  `INGEST_ELIGIBILITY_FILTER` stays `off`. No RLS, grant, or policy change; the
  new helper is revoked from `public` like `audience_verdict_of`.
  ⚠ **Superseded 2026-08-15:** both migrations are now applied to the live DB —
  see the rollout entry below.

### 2026-08-15 — `0037`/`0038` applied live; rollout stalled mid-back-fill

- **Applied to the live DB.** `0037` and `0038` are now applied (superseding the
  "not applied" notes in the two entries above). Both are pure DDL — two function
  bodies plus a `NOT VALID` CHECK — so applying them moved **no row's verdict**.
  Confirmed at the time: `prune_ineligible_jobs(false)` returned **0**, i.e. the
  stored serving set was still the pre-gate one.

- **Back-fill (§4d step 2) — COMPLETED later the same day** at
  `UPSERT_BATCH_SIZE=150`: `ats` 2,657/2,657 (`STATUS: OK`), `arbeitnow` 154/154,
  no `57014`. Stored `ineligible` 2,057 → **4,451** (+2,394 sponsored rows out of
  scope, against a ~2,366 forecast). The **served** set is therefore correct — every
  fresh active row got its verdict from the TS rule on the write path. The
  `recompute` for untouched rows is still outstanding and hit `57014` itself when
  called over PostgREST as `service_role`; it must run in the SQL editor as
  `postgres` (§4d step 3). It is atomic, so that timeout changed nothing. The
  original failure is kept below as the record of how it was diagnosed.

- **Back-fill, as it stood mid-session (superseded above).** One `fetch:all` with
  `INGEST_ELIGIBILITY_FILTER=off`: `arbeitnow` wrote all 154 rows, but `ats`
  committed only **500 of 2,657** before `upsert_jobs` returned Postgres `57014`
  *canceling statement due to statement timeout*; a solo retry (no concurrency)
  committed **0**, hitting the 90 s client timeout instead. `himalayas` failed
  identically. That co-failure is the useful signal: `himalayas` writes
  `country: null` and is untouched by the gate, so the cause is the 500-row
  `UPSERT_BATCH` against this instance, not the destination gate. Read RPCs
  (`store_summary`) stayed instant throughout — no outage, a heavy-write limit.
  Left for the scheduled 8-hourly workflow to finish (user's call, no code change).

- **Deliberately NOT run, and why it matters here.** No `recompute_audience_verdict`,
  no `purge:ineligible --apply`, and `INGEST_ELIGIBILITY_FILTER` stays `off`. The
  recompute reads `jobs.country`; with most ATS rows still NULL it would judge them
  "unresolved" and, under the strict default, mark the ~316 genuinely in-scope
  sponsored rows `ineligible`. Flipping the ingest filter on would upgrade that from
  *hidden* to *deleted-before-write* and unrecoverable (§4b, one-way lean). **A
  half-back-filled `jobs.country` is the one state in which the documented step 3 is
  actively destructive** — that is why it is flagged in §4d rather than left implicit.

- **Serving-set side effect to be aware of.** Stored `ineligible` rows went 0 →
  **2,057**. Most are not gate flips: with the ingest filter parked `off`, rows that
  were previously *dropped before the write* are now stored and merely hidden by the
  `0028` RLS predicate (`audience_verdict <> 'ineligible'`). Confidentiality is
  unchanged — anon/auth still cannot read them — but the table now grows faster than
  it did, which matters on the free tier until the filter goes back `on`.

- **New finding, closed by `0039` (applied 2026-08-15).** `prune_ineligible_jobs`
  (`0009`) still does a bare `delete from jobs where audience_verdict='ineligible'`,
  while `saved_jobs.job_fingerprint` cascades off `jobs.fingerprint`. `0029` closed
  exactly this hole for `prune_expired_jobs` and this RPC was missed. Harmless while
  'ineligible' was a trickle; the §4d cleanup makes it a ~2,700-row delete that would
  silently take every bookmark on those rows with it. `0039` mirrors `0029`'s
  `not exists` guard on **both** the delete and the dry-run count — so the §4d
  cleanup can no longer cascade a bookmark away. Applied; purge itself still
  blocked on the back-fill above.

- **Unchanged.** No RLS, policy, grant, or role change this session. The `0038`
  CHECK remains `NOT VALID` (promotion is §4d step 4, after the back-fill).

### 2026-08-24 — new outbound source (Job Bank feed) + `expire_stale_jobs` signature change
- **Scope.** Added the Canada Job Bank foreign-candidate source (ARCHITECTURE.md
  §4f) and gave `expire_stale_jobs` per-source windows (`0041`). No RLS, policy,
  role, grant-surface or secret change; no new dependency.
- **New outbound HTTP surface, and how it is bounded.** This is a fetch to a
  third-party host from the process that holds `SUPABASE_SERVICE_ROLE_KEY`, so
  the endpoint is a **module constant, not config** (`src/sources/jobbank/feed.ts`)
  — an env-tunable host would make a typo'd or tampered `.env` an SSRF primitive.
  `buildFeedUrl` re-asserts `https:` + `www.jobbank.gc.ca` after building, every
  query value goes through `URLSearchParams` (encoded, never concatenated), and
  the province shard is checked against a 13-value whitelist. Covered by
  `feed.test.ts`, including a crafted query that tries to move the host.
- **XML parsing is the real attack surface here, and it is not a parser.**
  Instead of adding an XML library that must be *configured* to refuse DTDs and
  external entities (getting that wrong is silent), `parse.ts` reads a fixed set
  of elements with anchored patterns, expands **only** the five predefined XML
  entities plus numeric character references, and **rejects any payload
  containing `<!DOCTYPE`/`<!ENTITY` outright**. There is no code path that can
  resolve an external or custom entity, so there is nothing to misconfigure.
  Pinned by tests: an XXE payload throws, `&xxe;` stays literal text, and
  `&amp;lt;` does not double-decode into `<`.
- **Response bounds.** 8 MB body ceiling (checked on `content-length` *and* on
  the consumed text), 500-entry parse cap, 30s request timeout, and a
  `Crawl-delay: 5`-derived spacing between requests — the site publishes that
  delay and rejects unidentified clients, so politeness is enforced in code
  rather than left to etiquette.
- **`SECURITY DEFINER` change — `expire_stale_jobs(integer)` → `(integer, jsonb)`.**
  The old signature is **dropped** (a defaulted second parameter would have made
  `expire_stale_jobs(3)` an ambiguous overload, `42725`, breaking the pipeline's
  existing call). Dropping a function drops its grants, so `0041` re-applies
  `revoke all … from public` + `grant execute … to service_role` on the new
  signature — a fresh DB and an upgraded one end up identical. The `0013` floor
  (`p_days >= 1`) is preserved, and the same floor now guards every per-source
  window: `p_overrides` must be a JSON **object** whose values are whole numbers
  `>= 1`, validated **before** any row is touched, so a bad value can neither
  wipe the table nor surface as an unattributable mid-`UPDATE` cast error.
  Source *names* are validated in TypeScript against `SOURCE_NAMES` instead —
  SQL cannot know which names are current without duplicating the registry, and
  a typo'd name must crash at startup rather than silently leave that source on
  the default window.
- **Data-exposure note.** These rows are Canadian public job postings; nothing
  personal is ingested. The composed `description` is built from feed fields we
  already store, and `raw_json` (local store only, per the existing no-`raw_json`
  -in-Supabase rule) holds the parsed entry, not the raw response.
- **Pre-existing issue found, NOT fixed (out of scope).**
  `src/sources/himalayas/client.test.ts` is flaky on `master` (fails 5/5 on a
  clean worktree here, intermittently elsewhere): with `softBudgetMs = 0` the
  client tests `Date.now() > softDeadlineAt`, which is false when page 0 returns
  within the same millisecond, so it fetches a second page. A boundary
  (`>=`) question in paging, not a security issue — flagged so it is not
  mistaken for fallout from this change.

<!-- Append new sessions above this line. Keep §1–§4 as the living checklist. -->

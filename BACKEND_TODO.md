# Backend — Remaining Tasks

Everything in this file requires **a dashboard, a DNS record, or an infra dependency I can't touch from code**. Ordered by impact. Priorities: **P0** = do before real users hit prod. **P1** = do in the first week. **P2** = nice-to-have / scale-out.

Sections:

1. [Supabase dashboard](#1-supabase-dashboard)
2. [Deployment platform (Vercel / Fly / Render)](#2-deployment-platform-vercel--fly--render)
3. [Edge layer (Cloudflare or Vercel Firewall)](#3-edge-layer-cloudflare-or-vercel-firewall)
4. [GitHub](#4-github)
5. [DNS + email deliverability](#5-dns--email-deliverability)
6. [Monitoring](#6-monitoring)
7. [Scale-out (only if you go multi-instance)](#7-scale-out-only-if-you-go-multi-instance)
8. [Post-deploy verification checklist](#8-post-deploy-verification-checklist)
9. [Reference — production deploy prompt](#9-reference--production-deploy-prompt)

---

## 1. Supabase dashboard

### 1.1 Apply the pending migrations  · P0
Run the following in order in the SQL editor (all idempotent). Use the checker query I gave you to confirm each landed:

| # | File | Adds |
|---|---|---|
| 15–26 | run only the ones the checker says are missing | pre-existing schema |
| 27 | `0027_profiles_status.sql` | `profiles.status` + `status_of()` + `set_user_status()` |
| 28 | `0028_admin_audit_log.sql` | `admin_audit_log` table + `log_admin_event()` + audited RPCs |
| 29 | `0029_gate_authed_on_active.sql` | suspended users can't mutate |
| 30 | `0030_role_statement_timeouts.sql` | `anon`=5s, `authenticated`=10s statement cap |

### 1.2 URL Configuration  · P0
**Authentication → URL Configuration**
- **Site URL**: your production web URL (e.g. `https://app.example.com`).
- **Redirect URLs**: add each of these, one per line:
  - `https://<web-domain>/auth/callback`
  - `https://<admin-domain>/auth/callback`
  - `http://localhost:3000/auth/callback` (dev)
  - `http://localhost:3001/auth/callback` (dev)

> No trailing slashes. No `/rest/v1/` suffix.

### 1.3 Custom SMTP  · P0
**Authentication → SMTP Settings** → enable Custom SMTP with Resend (or your provider).

Why it matters: Supabase built-in SMTP is capped at **3 emails/hour project-wide**. Signup confirmation + password reset break at any real scale, AND the low cap can be weaponized to DoS your auth flow. Reuse `RESEND_API_KEY` from your existing env.

### 1.4 JWT expiry  · P0
**Authentication → Sessions (or "JWT" tab)**
- Change JWT expiry from **3600** → **900** (15 min).

Why: shrinks the "suspended user still has valid access token" window from 1 h to 15 min. Refresh tokens continue to work — users won't see re-logins.

### 1.5 Rate limits  · P0
**Authentication → Rate Limits**
- **Sign-ins** per IP / hour: **30**
- **Sign-ups** per IP / hour: **10**
- **Password resets** per email / hour: **3**
- Leave token verification defaults.

### 1.6 Password policy  · P1
**Authentication → Password Policy**
- **Min length**: **12**
- **Required char types**: ≥ 3 of 4 (lower / upper / digit / symbol)
- **Check against HIBP (Have I Been Pwned)**: **enable**

Server-side signup password checks in code are client-only right now (see [L2 in the audit](#audit-carry-overs)). This dashboard policy is the authoritative fix.

### 1.7 CAPTCHA (hCaptcha)  · P1
**Authentication → Bot and Abuse Protection**
1. Sign up at https://www.hcaptcha.com/ (free), create a sitekey.
2. Paste **Site Key** + **Secret** into Supabase.
3. Toggle for **Sign-in**, **Sign-up**, **Password recovery**.
4. Ping me — I'll wire the hCaptcha widget on the frontend forms and thread the `captchaToken` through `signInWithPassword` / `signUp` / `resetPasswordForEmail`.

### 1.8 Review admins  · P1
```sql
select id, email, role from public.profiles where role = 'admin' order by created_at;
```
Anyone unexpected: `select public.set_user_role('<uid>', 'user');` (now logs to `admin_audit_log`).

### 1.9 pg_cron sanity check  · P1
```sql
select jobid, schedule, command from cron.job where command ilike '%prune_expired_jobs%';
```
Should return one row on `17 3 * * *`. If not, re-apply `0006_schedule_prune.sql`.

---

## 2. Deployment platform (Vercel / Fly / Render)

### 2.1 Environment variables  · P0
Set on **both** web and admin projects:

| Var | Value | Where |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | project URL | both |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key | both |
| `SUPABASE_SERVICE_ROLE_KEY` | service-role key | **both** (needed for `/api/account/delete` and `/api/users/[id]/status`) — mark as **Sensitive / Encrypted** |

> Do NOT prefix service-role with `NEXT_PUBLIC_`. That bundles it into client JS.

Confirm production values don't have CRLF line endings or trailing slashes.

### 2.2 Preview / branch deployments  · P1
Vercel previews are **public by default**. The admin app's UI shell (empty tables etc.) leaks in previews.
- **Settings → Deployment Protection** on the *admin* project → enable **Vercel Authentication** (Standard Protection). Web can stay public.

### 2.3 HTTPS-only + HSTS preload  · P1
- HTTPS redirect: enabled by default on Vercel; verify on Fly/Render.
- The HSTS header is set in code (`next.config.mjs`). Once you've been on HTTPS for a couple of weeks with no plans to downgrade, submit your domain to https://hstspreload.org/.

---

## 3. Edge layer (Cloudflare or Vercel Firewall)

The in-code per-IP rate limit is a single-process backstop. The real defense lives at the edge.

### 3.1 Rate limits  · P0
Pick one — Vercel Firewall or Cloudflare Rate Limiting Rules. Suggested rules per IP:

| Path | Limit |
|---|---|
| `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/auth/callback` | 30 req / min |
| `/api/*` | 60 req / min |
| Everything else | 300 req / min |

### 3.2 If you use Cloudflare  · P1
Proxy DNS through Cloudflare, then:
- **Security → Bots → Bot Fight Mode**: on (free).
- **Security → WAF → Managed Rules**: turn on Cloudflare Managed Ruleset (free tier).
- **DNS → Settings**: enable DNSSEC.
- If you also use Vercel, keep Vercel's "Cloudflare in front" setting on so `x-forwarded-for` still parses. The rate-limit helper in code reads `x-forwarded-for` first, so this Just Works.

---

## 4. GitHub

### 4.1 Branch protection on `master`  · P0
**Settings → Branches → Add rule**
- Require pull request before merging
- Require status checks (typecheck + tests)
- Block force pushes
- Require signed commits (optional but nice)

### 4.2 Secret scanning + push protection  · P0
**Settings → Code security and analysis**
- **Secret scanning**: on
- **Push protection**: on ← blocks secrets at `git push` time

### 4.3 Dependabot  · P0
Same page:
- **Dependabot alerts**: on
- **Dependabot security updates**: on
- **Dependabot version updates**: the `.github/dependabot.yml` I committed handles this.

### 4.4 Actions permissions  · P1
**Settings → Actions → General**
- Workflow permissions: **Read repository contents only**
- Allow GitHub Actions to create/approve PRs: **off**

### 4.5 Actions secrets review  · P1
**Settings → Secrets and variables → Actions**. Should only contain:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `RESEND_API_KEY` · `NOTIFY_FROM_EMAIL` · `NOTIFY_APP_URL` (if you run `notify:users`)

Anything else, audit why.

---

## 5. DNS + email deliverability

### 5.1 Verify sending domain in Resend  · P0
**Resend dashboard → Domains → Add**. Follow the SPF + DKIM records they give you.

### 5.2 DMARC record  · P1
At your DNS host:
```
_dmarc.<your-domain>   TXT   "v=DMARC1; p=quarantine; rua=mailto:dmarc@<your-domain>"
```

Once you've watched DMARC reports for a few weeks and nothing legitimate is failing, upgrade `p=quarantine` → `p=reject`.

### 5.3 CAA records  · P1
Lock which CAs can issue certs for your domain:
```
<root>   CAA   0 issue "letsencrypt.org"
<root>   CAA   0 issuewild ";"
```

### 5.4 Stale subdomain sweep  · P1
Audit your DNS zone for any CNAME pointing at a deleted Vercel / Heroku / Fly app. Delete or repoint — subdomain-takeover risk otherwise.

---

## 6. Monitoring

### 6.1 Admin audit log  · P0
`admin_audit_log` is a table in the DB (migration 0028). You have three options:

- **SQL editor query, saved as a Dashboard widget**: easiest.
- **Build `/admin/audit` page**: I can wire this — small task, tell me when.
- **Log drain to Logflare / Datadog**: Supabase Pro-only.

Weekly review query:
```sql
select action, count(*), max(created_at) as latest
from public.admin_audit_log
where created_at > now() - interval '7 days'
group by action
order by count(*) desc;
```

### 6.2 Failed job / worker alerts  · P1
`ingestion_runs` table (migration 0012) records every pipeline run. Set up an alert on:
```sql
select source_name, status, message, created_at
from public.ingestion_runs
where created_at > now() - interval '1 day' and status = 'error';
```

### 6.3 Uptime  · P2
Any external pinger (BetterStack, UptimeRobot). Hit `/` on web + admin every 5 min.

---

## 7. Scale-out (only if you go multi-instance)

The rate limit helper (`apps/*/lib/rate-limit.ts`) is in-memory. Fine on 1 instance; gives `N × max` effective limit on N instances.

### 7.1 Upstash Redis  · P2
1. https://upstash.com/ → new Redis DB in your Vercel region.
2. Copy `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`.
3. Add to Vercel env vars on both apps.
4. Ping me — I'll swap `checkBucket()` to `@upstash/ratelimit` in one PR. Every call site stays identical.

---

## 8. Post-deploy verification checklist

Run each of these after production is up. Anything that fails, come back and fix.

- [ ] `curl -I https://<web>/` returns headers: `Strict-Transport-Security`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`.
- [ ] Same for `https://<admin>/`, plus `Content-Security-Policy` (admin CSP is static in `next.config.mjs`).
- [ ] Loading `https://<web>/` in DevTools: response has `Content-Security-Policy: … 'nonce-<random>' …`, and the theme-hydration `<script nonce="…">` in the HTML has a **matching** nonce.
- [ ] `https://<web>/auth/callback?next=evil.com&code=anything` redirects to `/jobs`, NOT `evil.com`.
- [ ] Sign up a brand-new account from a real inbox. Confirmation email arrives, link lands you on `/jobs` signed in.
- [ ] With that same non-admin account, load `https://<admin>/` → redirected to `/login` (403 gate).
- [ ] Promote yourself to admin, then suspend a test user via the admin UI:
  ```sql
  select * from public.admin_audit_log order by created_at desc limit 1;
  ```
  Should show `action='set_user_status'`, `old_value={"status":"active"}`, `new_value={"status":"suspended"}`, `metadata={ip,ua,source}`.
- [ ] Sign in as the suspended user, try `POST /api/account/delete` → **403 forbidden**.
- [ ] Same suspended user calls `select public.mark_all_notifications_read()` → **42501**.
- [ ] Reactivate the test user; the same calls succeed.
- [ ] `POST /api/users/<any>/status` with `Origin: https://evil.com` → **403 bad origin**.
- [ ] `POST /api/account/delete` with `Content-Length: 999999` → **413 payload too large**.

---

## Audit carry-overs

Items from the security audit that can't be fully solved in code:

- **H2** — Auth-endpoint rate limiting → [1.5](#15-rate-limits--p0) (tighten Supabase) + [3.1](#31-rate-limits--p0) (edge WAF).
- **M1 (other half)** — Access-token TTL → [1.4](#14-jwt-expiry--p0) (lower to 15 min). The DB-side gate (0029) is already in code.
- **M3** — Shared rate-limit store → [7.1](#71-upstash-redis--p2) (Upstash swap, only when multi-instance).
- **L2** — Signup password complexity server-side → [1.6](#16-password-policy--p1) (Supabase dashboard).
- **L3** — `auth.reauthenticate()` for password change: intentionally deferred. The current re-signin pattern works and the UX change (email code round-trip) is a product decision. Flag if you want me to convert.

---

## 9. Reference — production deploy prompt

Keep this around for the day you deploy — it's the Step 5 spec:

```
Deployment of a Next.js 14 monorepo to production. Two apps: apps/web (user
surface) on its own domain, apps/admin (admin surface) on another. All
mock-to-Supabase wiring done locally; everything works in dev.

Read FRONTEND_WIRING.md section "Step 5" — that's the spec.

Goal: get both apps running in production against the live Supabase project,
with email confirmation that works at real-user scale.

Tasks:
1. Pick (or confirm) the deployment target (Vercel / Fly / Render / etc.).
2. Set env vars in each app's deployment:
   - NEXT_PUBLIC_SUPABASE_URL
   - NEXT_PUBLIC_SUPABASE_ANON_KEY
   - SUPABASE_SERVICE_ROLE_KEY (needed by both /api/account/delete and
     /api/users/[id]/status — mark Sensitive/Encrypted)
3. In Supabase dashboard → Authentication → URL Configuration:
   - Update Site URL to the production web URL.
   - Add redirect URLs for both production domains, with /** wildcards.
   - Keep the localhost entries too (for dev).
4. In Supabase dashboard → Authentication → SMTP Settings: enable Custom
   SMTP with Resend (or the chosen provider). The notifier already uses
   Resend (src/notify/email.ts) — same provider, same domain, separate
   purpose. Supabase's built-in SMTP is 3 emails/hour project-wide; that
   breaks signup confirmation at any real scale.
5. Smoke-test: sign up a brand-new account on the deployed web app from a
   real inbox, click the confirmation email, verify you land on /jobs
   signed in. Then try /admin (should be denied for a non-admin account).
6. Confirm production env vars don't have CRLF line endings or trailing
   slashes — that bit me before. URL must be the project origin only
   (no /rest/v1/).

Cadence: ask me which deployment target, then walk me through each step
in order. Wait between steps.
```

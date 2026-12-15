/**
 * Digest rendering + Resend delivery.
 *
 * Rendering and sending are split: renderDigest() is pure (easy to eyeball in a
 * dry run / unit test), sendEmail() is the only thing that touches the network.
 * Resend is called through its plain HTTP API with requestWithRetry — no SDK, so
 * this adds no dependency, consistent with SupabaseJobStore's fetch-only style.
 *
 * The HTML is built for the email world, not the browser: table scaffold (Outlook
 * renders nothing else reliably), inline styles everywhere with a tiny <style>
 * block only for the mobile media query, fluid width capped at 600px, web-safe
 * font stack, and a bulletproof CTA button. Aesthetic is the app's own
 * Apple-inspired minimal: #f5f5f7 canvas, one white card, #007AFF accent.
 */
import { createHash } from 'node:crypto';
import { requestWithRetry, HttpError } from '../util/http';
import { config } from '../config';
import type { Logger } from '../util/logger';
import type { UserDigest, MatchRow } from './types';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/** HTML-escape untrusted job text (titles/companies come from third parties). */
function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** "Paris, FR" / "Télétravail" / "London" — a short, human location line. */
function locationLabel(j: MatchRow): string {
  if (j.is_remote === 'remote') {
    const where = j.country ? ` (${j.country})` : '';
    return `Télétravail${where}`;
  }
  const parts = [j.city, j.country].filter((p): p is string => !!p);
  return parts.length ? parts.join(', ') : 'Lieu non précisé';
}

/** "il y a 2 j" / "aujourd'hui" — a short, relative posted-date label, or null. */
function postedLabel(iso: string | null): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const days = Math.floor((Date.now() - t) / 86_400_000);
  if (days <= 0) return "aujourd'hui";
  if (days === 1) return 'hier';
  return `il y a ${days} j`;
}

/** First name from a full name, for a friendly greeting. */
function firstName(full: string | null): string | null {
  const name = (full ?? '').trim().split(/\s+/)[0];
  return name ? name : null;
}

/** "29 juin 2026" — today in French, for the header kicker (empty if unavailable). */
function todayLabel(): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  } catch {
    return '';
  }
}

/** Small rounded label — the location / télétravail badge. `accent` tints it blue. */
function chip(label: string, accent = false): string {
  const bg = accent ? '#eaf2ff' : '#f0f0f2';
  const fg = accent ? '#0064d2' : '#6e6e73';
  return `<span style="display:inline-block;padding:3px 10px;border-radius:100px;background:${bg};color:${fg};font-size:12px;font-weight:600;line-height:1.5;white-space:nowrap;">${esc(label)}</span>`;
}

/** Only render third-party links that are real https URLs (ARCHITECTURE.md §8.7). */
function safeUrl(url: string | null): string | null {
  return url && /^https:\/\//i.test(url) ? url : null;
}

export function renderDigest(digest: UserDigest): RenderedEmail {
  const total = digest.jobs.length;
  const max = Math.max(1, config.notify.maxJobsPerDigest);
  const shown = digest.jobs.slice(0, max);
  const extra = total - shown.length;
  const name = firstName(digest.fullName);
  const appUrl = config.notify.appUrl;

  const subject =
    total === 1
      ? '1 nouvelle offre correspond à votre profil'
      : `${total} nouvelles offres correspondent à votre profil`;

  const greeting = name ? `Bonjour ${name},` : 'Bonjour,';
  const intro =
    total === 1
      ? 'Une nouvelle offre correspond à votre profil.'
      : `${total} nouvelles offres correspondent à votre profil.`;
  const date = todayLabel();
  const kicker = date ? `Votre sélection · ${date}` : 'Votre sélection';

  // --- plain-text part (always present; many clients prefer/show it) ----------
  const textLines: string[] = ['GlobalEmploi', '', greeting, '', intro, ''];
  shown.forEach((j, i) => {
    const company = j.company ? ` — ${j.company}` : '';
    const posted = postedLabel(j.posted_date);
    const meta = [locationLabel(j), `via ${j.source_name}`, posted].filter(Boolean).join(' · ');
    const url = safeUrl(j.source_url);
    textLines.push(`${i + 1}. ${j.title}${company}`);
    textLines.push(`   ${meta}`);
    if (url) textLines.push(`   ${url}`);
    textLines.push('');
  });
  if (extra > 0) textLines.push(`+ ${extra} autre(s) offre(s).`, '');
  if (appUrl) {
    textLines.push(`Voir toutes les offres : ${appUrl}`);
    textLines.push(`Gérer mes préférences / me désinscrire : ${appUrl}/profile`);
  }
  const text = textLines.join('\n');

  // --- HTML part: one <tr> per job, divider above each ------------------------
  const items = shown
    .map((j) => {
      const url = safeUrl(j.source_url);
      // RemoteOK requires a dofollow backlink (§8.8); others are fine with nofollow.
      const rel = j.source_name === 'remoteok' ? 'noopener noreferrer' : 'noopener noreferrer nofollow';
      const titleHtml = esc(j.title);
      const title = url
        ? `<a href="${esc(url)}" rel="${rel}" style="color:#1d1d1f;text-decoration:none;">${titleHtml}</a>`
        : titleHtml;
      const arrow = url ? ` <span style="color:#007AFF;font-weight:700;">&rarr;</span>` : '';
      const company = j.company
        ? `<div style="font-size:14px;color:#6e6e73;margin-top:3px;">${esc(j.company)}</div>`
        : '';
      const posted = postedLabel(j.posted_date);
      const sub = [`via ${j.source_name}`, posted].filter((p): p is string => !!p).map(esc).join(' · ');
      return `
              <tr><td style="padding:18px 0;border-top:1px solid #ececef;">
                <div style="font-size:16px;font-weight:600;line-height:1.35;color:#1d1d1f;">${title}${arrow}</div>
                ${company}
                <div style="margin-top:9px;">${chip(locationLabel(j), j.is_remote === 'remote')}<span style="font-size:12px;color:#86868b;">&nbsp;&nbsp;${sub}</span></div>
              </td></tr>`;
    })
    .join('');

  const more =
    extra > 0
      ? `
              <tr><td style="padding:16px 0 0;border-top:1px solid #ececef;font-size:14px;color:#6e6e73;">+ ${extra} autre${
          extra > 1 ? 's' : ''
        } offre${extra > 1 ? 's' : ''}${appUrl ? ', à découvrir sur le site.' : '.'}</td></tr>`
      : '';

  // Bulletproof CTA button (table + bgcolor, not a styled <a>) — only with a URL.
  const cta = appUrl
    ? `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:30px auto 4px;">
                <tr><td align="center" bgcolor="#007AFF" style="border-radius:12px;">
                  <a href="${esc(appUrl)}" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">Voir toutes les offres &rarr;</a>
                </td></tr>
              </table>`
    : '';

  // Footer always explains WHY they got this and how to stop (CAN-SPAM / RGPD).
  const footer = appUrl
    ? `<p style="margin:0;font-size:12px;line-height:1.6;color:#86868b;">
           Vous recevez cet email car vous avez activé les alertes emploi sur GlobalEmploi.<br>
           <a href="${esc(appUrl)}/profile" style="color:#86868b;">Gérer mes préférences</a> &nbsp;&middot;&nbsp;
           <a href="${esc(appUrl)}/profile" style="color:#86868b;">Me désinscrire</a>
         </p>`
    : `<p style="margin:0;font-size:12px;line-height:1.6;color:#86868b;">
           Vous recevez cet email car vous avez activé les alertes emploi sur GlobalEmploi.
         </p>`;

  // Hidden preheader = the inbox preview line (first job, then collapsed).
  const preheader = esc(
    `${shown[0]?.title ?? 'Nouvelles offres'}${total > 1 ? ` et ${total - 1} autre(s)` : ''}`,
  );

  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${esc(subject)}</title>
  <style>
    @media only screen and (max-width:600px){
      .card{ padding:26px 22px !important; }
      .pad{ padding-left:18px !important; padding-right:18px !important; }
      .h1{ font-size:24px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f5f5f7;-webkit-font-smoothing:antialiased;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1d1d1f;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f5f5f7" style="background:#f5f5f7;">
    <tr><td align="center" style="padding:32px 16px 40px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
        <tr><td class="pad" style="padding:0 6px 18px;">
          <span style="font-size:15px;font-weight:700;letter-spacing:0.3px;color:#1d1d1f;">GlobalEmploi<span style="color:#007AFF;">.</span></span>
        </td></tr>
        <tr><td>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="background:#ffffff;border-radius:18px;">
            <tr><td class="card" style="padding:34px 36px;">
              <div style="font-size:12px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;color:#86868b;">${esc(kicker)}</div>
              <h1 class="h1" style="margin:11px 0 8px;font-size:27px;line-height:1.15;font-weight:700;letter-spacing:-0.02em;color:#1d1d1f;">${esc(greeting)}</h1>
              <p style="margin:0;font-size:16px;line-height:1.5;color:#6e6e73;">${esc(intro)}</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;">${items}${more}</table>
              ${cta}
            </td></tr>
          </table>
        </td></tr>
        <tr><td class="pad" style="padding:22px 6px 0;">${footer}</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  return { subject, html, text };
}

/**
 * Send one rendered email via Resend. Throws HttpError on a non-2xx response so
 * the caller records the digest as 'failed'. Returns the Resend message id.
 *
 * Idempotency: the `Idempotency-Key` is a hash of the EXACT request body (unless
 * `idempotencyKey` is supplied to override, e.g. in tests). This is deliberate —
 * Resend dedupes identical requests for 24h, but returns 409 invalid_idempotent_
 * request when the same key is reused with a DIFFERENT body. Deriving the key FROM
 * the body makes that 409 structurally impossible:
 *   * identical body  => identical key => a requestWithRetry 429/5xx retry (same
 *     body+headers), or a crash-rerun that produced the very same digest, dedupes
 *     safely and is never delivered twice;
 *   * changed body    => new key       => it sends. A held window that now matches
 *     MORE jobs is a genuinely different digest, so it must (and does) go out — not
 *     collide with the smaller digest's key.
 */
export async function sendEmail(
  to: string,
  email: RenderedEmail,
  logger?: Logger,
  idempotencyKey?: string,
): Promise<string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.notify.resendApiKey}`,
    'Content-Type': 'application/json',
  };
  // Serialize the body once, then key off it, so the key and the bytes we POST can
  // never drift apart (the cause of a spurious 409).
  const body = JSON.stringify({
    from: config.notify.fromEmail,
    to: [to],
    subject: email.subject,
    html: email.html,
    text: email.text,
  });
  headers['Idempotency-Key'] = idempotencyKey ?? createHash('sha1').update(body).digest('hex');
  // Standard unsubscribe header — improves inbox placement and lets clients show
  // a native "unsubscribe" affordance. We only have a GET preferences page, so we
  // advertise the URL (no List-Unsubscribe-Post: that needs a one-click POST URL).
  if (config.notify.appUrl) headers['List-Unsubscribe'] = `<${config.notify.appUrl}/profile>`;

  const res = await requestWithRetry(RESEND_ENDPOINT, {
    method: 'POST',
    headers,
    body,
    logger,
    // Resend rate-limits with 429; requestWithRetry already backs off on those.
  });
  const payload = (await res.json().catch(() => ({}))) as { id?: string };
  if (!payload.id) {
    // 2xx without an id is unexpected — surface it like a failure.
    throw new HttpError(res.status, RESEND_ENDPOINT, JSON.stringify(payload));
  }
  return payload.id;
}

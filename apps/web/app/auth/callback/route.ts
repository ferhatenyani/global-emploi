import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Handles the redirect from Supabase email-confirmation links.
// Supabase appends `?code=...`; we exchange it for a session cookie, then
// bounce the user into the app (or back to login on failure).

// Open-redirect guard: only allow relative same-origin paths. Without this,
// `${origin}${next}` with next=`evil.com` becomes `https://yourdomain.comevil.com`
// (different host) and next=`@evil.com` resolves to host=`evil.com`.
function safeNext(raw: string | null, fallback: string): string {
  if (!raw) return fallback;
  if (!raw.startsWith('/')) return fallback;
  if (raw.startsWith('//')) return fallback;
  if (raw.startsWith('/\\')) return fallback;
  return raw;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  // Default landing = /onboarding, not /jobs. A user coming through the email
  // confirmation link is almost always brand-new and needs to complete setup
  // before the middleware would let them into /jobs anyway. Users who already
  // onboarded (rare on this route — password-reset callbacks pass an explicit
  // `next`) will be bounced through by the middleware onboarding check falling
  // through: profile.onboarding_completed_at is set, so /onboarding immediately
  // no-ops and lets them into their `?next` destination.
  const next = safeNext(searchParams.get('next'), '/onboarding');

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/login?error=auth-callback-failed`);
}

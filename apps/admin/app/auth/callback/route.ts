import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Handles the redirect from Supabase email-confirmation / password-reset links.
// Admins don't normally sign up here, but the same handler is needed for
// password-reset flows triggered from the admin login page.

// Open-redirect guard: only allow relative same-origin paths. Without this,
// `${origin}${next}` with next=`evil.com` resolves to `https://yourdomain.comevil.com`
// (different host) and next=`@evil.com` to host=`evil.com`.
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
  const next = safeNext(searchParams.get('next'), '/');

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/login?error=auth-callback-failed`);
}

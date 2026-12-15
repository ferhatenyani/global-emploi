import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { callerIp, checkBodySize, checkBucket, sameOrigin } from '@/lib/rate-limit';

export const runtime = 'nodejs';
// Belt + suspenders: POST is dynamic by default in Next 14, but pinning this
// keeps the route honest against future framework default changes — any auth-
// dependent handler must never be statically cached / re-used across users.
export const dynamic = 'force-dynamic';

// Wipes the calling user's auth.users row via the Admin API. Profile rows are
// removed by the ON DELETE CASCADE on profiles.id → auth.users.id (migration
// 0002); the client no longer calls delete_my_account first — see the L5
// audit note. This handler is the only leg the browser can't do because the
// Admin API requires the service-role key.

const BODY_MAX_BYTES = 1024; // this route reads no body — keep the surface tiny
const PER_UID_WINDOW_MS = 60_000;
const PER_UID_MAX = 3;   // "I clicked delete twice" is fine; 4th is abuse
const PER_IP_WINDOW_MS = 60_000;
const PER_IP_MAX = 20;   // stops a single IP from cycling many accounts

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'bad origin' }, { status: 403 });
  }
  const bodyErr = checkBodySize(request, BODY_MAX_BYTES);
  if (bodyErr) {
    return NextResponse.json({ error: bodyErr.error }, { status: 413 });
  }

  // Per-IP first — cheapest to reject and catches unauth spam before the
  // Supabase getUser round-trip.
  const ipLimit = checkBucket({
    namespace: 'account-delete:ip',
    key: callerIp(request),
    windowMs: PER_IP_WINDOW_MS,
    max: PER_IP_MAX,
  });
  if (!ipLimit.ok) {
    return NextResponse.json(
      { error: 'too many requests' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfter) } },
    );
  }

  const supabase = await createServerSupabase();
  const { data, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !data.user) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }
  const uid = data.user.id;

  const uidLimit = checkBucket({
    namespace: 'account-delete:uid',
    key: uid,
    windowMs: PER_UID_WINDOW_MS,
    max: PER_UID_MAX,
  });
  if (!uidLimit.ok) {
    return NextResponse.json(
      { error: 'too many requests' },
      { status: 429, headers: { 'Retry-After': String(uidLimit.retryAfter) } },
    );
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !url) {
    return NextResponse.json({ error: 'server not configured' }, { status: 500 });
  }

  const admin = createSupabaseAdmin(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Deleting the auth.users row cascades into profiles → saved_jobs +
  // notifications via the FKs declared in migration 0002.
  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}

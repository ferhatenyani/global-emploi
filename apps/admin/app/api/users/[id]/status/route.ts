import { NextResponse } from 'next/server';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { callerIp, checkBodySize, checkBucket, sameOrigin } from '@/lib/rate-limit';

export const runtime = 'nodejs';
// Auth-dependent + service-role mutating — must never be statically cached.
export const dynamic = 'force-dynamic';

// POST /api/users/:id/status
// Body: { status: 'active' | 'suspended' }
//
// Two-leg flow for instant suspend enforcement:
//   1. SECURITY DEFINER RPC `set_user_status` (migration 0028) — flips the
//      column, writes to admin_audit_log; is_admin() check + value validation
//      + self-target block live inside Postgres so this Route Handler cannot
//      accidentally bypass them.
//   2. service-role `auth.admin.signOut(uid)` — invalidates every active
//      session for the target user. Without this leg, a suspended user with
//      a valid access token could keep hitting PostgREST until the JWT
//      expires (default 1h). With it, revocation is immediate.
//
// If leg 2 fails after leg 1 committed, we COMPENSATE by flipping the column
// back to 'active' so the DB never lingers in "suspended in table, live in
// session" state.

const BODY_MAX_BYTES = 512; // { "status": "suspended" } fits in <30 B
const PER_UID_WINDOW_MS = 60_000;
const PER_UID_MAX = 20;
const PER_IP_WINDOW_MS = 60_000;
const PER_IP_MAX = 60;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'bad origin' }, { status: 403 });
  }
  const bodyErr = checkBodySize(request, BODY_MAX_BYTES);
  if (bodyErr) {
    return NextResponse.json({ error: bodyErr.error }, { status: 413 });
  }

  const ipLimit = checkBucket({
    namespace: 'user-status:ip',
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

  const { id: targetId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId)) {
    return NextResponse.json({ error: 'invalid user id' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid body' }, { status: 400 });
  }
  const nextStatus = (body as { status?: unknown })?.status;
  if (nextStatus !== 'active' && nextStatus !== 'suspended') {
    return NextResponse.json({ error: 'invalid status' }, { status: 400 });
  }

  // The cookie-bound client is what set_user_status reads auth.uid() /
  // is_admin() against. Calling the RPC through this same session is the
  // only way the is_admin() gate fires correctly — a service-role client
  // would bypass it (definer is_admin() reads auth.uid() which would be NULL).
  const supabase = await createServerSupabase();
  const { data: sessionData, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !sessionData.user) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }
  const callerUid = sessionData.user.id;

  if (callerUid === targetId) {
    return NextResponse.json({ error: 'cannot change own status' }, { status: 400 });
  }

  const uidLimit = checkBucket({
    namespace: 'user-status:uid',
    key: callerUid,
    windowMs: PER_UID_WINDOW_MS,
    max: PER_UID_MAX,
  });
  if (!uidLimit.ok) {
    return NextResponse.json(
      { error: 'too many requests' },
      { status: 429, headers: { 'Retry-After': String(uidLimit.retryAfter) } },
    );
  }

  // Leg 1 — flip the column + write the audit row inside the RPC.
  const ip = callerIp(request);
  const ua = request.headers.get('user-agent') ?? null;
  const { error: rpcError } = await supabase.rpc('set_user_status', {
    target_id: targetId,
    new_status: nextStatus,
    p_metadata: { ip, ua, source: 'api/users/[id]/status' },
  });
  if (rpcError) {
    const code = (rpcError as { code?: string }).code;
    if (code === '42501' || /forbidden/i.test(rpcError.message ?? '')) {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: rpcError.message }, { status: 400 });
  }

  // Leg 2 — instant session revocation. Only on suspend; reactivation
  // doesn't need it. On any failure here, COMPENSATE by flipping the column
  // back so we don't leave DB and session out of sync.
  if (nextStatus === 'suspended') {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      await rollback(supabase, targetId);
      return NextResponse.json(
        { error: 'server not configured: SUPABASE_SERVICE_ROLE_KEY missing' },
        { status: 500 },
      );
    }
    const admin = createSupabaseAdmin(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error: signOutError } = await admin.auth.admin.signOut(targetId);
    if (signOutError) {
      await rollback(supabase, targetId);
      return NextResponse.json(
        { error: `signOut failed; status rolled back: ${signOutError.message}` },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ ok: true, status: nextStatus });
}

async function rollback(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  targetId: string,
): Promise<void> {
  await supabase.rpc('set_user_status', { target_id: targetId, new_status: 'active' });
}

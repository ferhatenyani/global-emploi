import 'dotenv/config';

// Verifies the admin `/sources` "Offres" KPI against the real DB.
//
// Calls public.store_summary() via service-role (SECURITY DEFINER, bypasses
// RLS) — the canonical per-source total / active / expired snapshot the
// pipeline already uses for `inspect:store`. The admin "Offres" KPI should
// equal the `active` column. If you compared against an unfiltered
// Supabase Table view, you were reading `total` (active + expired).

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !SERVICE) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in env.');
  process.exit(1);
}

interface SummaryRow {
  source_name: string;
  total: number;
  active: number;
  expired: number;
  last_seen_at: string | null;
}

async function main() {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/store_summary`, {
    method: 'POST',
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`store_summary() failed: ${res.status} ${body.slice(0, 300)}`);
  }
  const rows = (await res.json()) as SummaryRow[];

  console.log('Per-source counts from public.store_summary() (service-role, bypasses RLS):\n');
  console.log(
    'source'.padEnd(18) + 'active'.padStart(8) + 'expired'.padStart(10) + 'total'.padStart(10) + '  last_seen_at',
  );
  console.log('-'.repeat(72));
  let tActive = 0;
  let tExpired = 0;
  let tTotal = 0;
  for (const r of rows) {
    tActive += Number(r.active);
    tExpired += Number(r.expired);
    tTotal += Number(r.total);
    console.log(
      r.source_name.padEnd(18) +
        String(r.active).padStart(8) +
        String(r.expired).padStart(10) +
        String(r.total).padStart(10) +
        '  ' +
        (r.last_seen_at ?? '—'),
    );
  }
  console.log('-'.repeat(72));
  console.log(
    'TOTAL'.padEnd(18) +
      String(tActive).padStart(8) +
      String(tExpired).padStart(10) +
      String(tTotal).padStart(10),
  );
  console.log('\nThe admin "Offres" card KPI shows the *active* column.');
  console.log('If you compared against an unfiltered Supabase Table view, you read *total* — which includes expired rows.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

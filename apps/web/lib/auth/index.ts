import { authRepo as mockAuthRepo } from '@jobmarket/mock';
import { authRepo as realAuthRepo } from './authRepo.real';

// Re-exported so UI callers can `instanceof` the sentinel without reaching
// into the .real module directly.
export { EmailNotConfirmedError } from './authRepo.real';

// Flip with NEXT_PUBLIC_USE_MOCK_AUTH=true to keep mock during local dev
// (useful when Supabase email confirmation is rate-limited).
//
// SECURITY: the mock auth repo accepts ANY credentials — never let it be
// reachable in a production build. `NODE_ENV` is known at build time, so this
// guard is statically eliminated to `realAuthRepo` when built with `next build`.
const useMock =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_USE_MOCK_AUTH === 'true';

export const authRepo = useMock ? mockAuthRepo : realAuthRepo;

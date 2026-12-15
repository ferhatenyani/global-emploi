import { adminAuthRepo as mockAdminAuthRepo } from '@jobmarket/mock';
import { adminAuthRepo as realAdminAuthRepo } from './adminAuthRepo.real';

// SECURITY: the mock admin-auth repo returns a seeded admin with no credential
// check — a prod build with this flag would be a full admin-panel bypass. Gated
// on NODE_ENV (build-time constant) so production always uses the real repo.
const useMock =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_USE_MOCK_AUTH === 'true';

export const adminAuthRepo = useMock ? mockAdminAuthRepo : realAdminAuthRepo;

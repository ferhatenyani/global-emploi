import {
  activityRepo as mockActivityRepo,
  adminRepo as mockAdminRepo,
  jobRepo as mockJobRepo,
  notificationRepo as mockNotificationRepo,
  sourceRepo as mockSourceRepo,
  userRepo as mockUserRepo,
} from '@jobmarket/mock';
import { jobRepo as realJobRepo } from './jobRepo.real';
import { sourceRepo as realSourceRepo } from './sourceRepo.real';
import { activityRepo as realActivityRepo } from './activityRepo.real';
import { userRepo as realUserRepo } from './userRepo.real';
import { adminRepo as realAdminRepo } from './adminRepo.real';
import { notificationRepo as realNotificationRepo } from './notificationRepo.real';

// Per-repo escape hatches. Mirror NEXT_PUBLIC_USE_MOCK_AUTH — flip to 'true'
// in .env.local to keep the seeded fixtures during offline / Supabase-down dev.
// Gated on NODE_ENV so a stray flag in a production build can't serve fake admin
// data or mask the real backend — statically eliminated at `next build`.
const mocksAllowed = process.env.NODE_ENV !== 'production';
const useMockJobs = mocksAllowed && process.env.NEXT_PUBLIC_USE_MOCK_JOBS === 'true';
const useMockSources = mocksAllowed && process.env.NEXT_PUBLIC_USE_MOCK_SOURCES === 'true';
const useMockActivity = mocksAllowed && process.env.NEXT_PUBLIC_USE_MOCK_ACTIVITY === 'true';
const useMockUsers = mocksAllowed && process.env.NEXT_PUBLIC_USE_MOCK_USERS === 'true';
const useMockAdmin = mocksAllowed && process.env.NEXT_PUBLIC_USE_MOCK_ADMIN === 'true';
const useMockNotifications =
  mocksAllowed && process.env.NEXT_PUBLIC_USE_MOCK_NOTIFICATIONS === 'true';

export const jobRepo = useMockJobs ? mockJobRepo : realJobRepo;
export const sourceRepo = useMockSources ? mockSourceRepo : realSourceRepo;
export const activityRepo = useMockActivity ? mockActivityRepo : realActivityRepo;
export const userRepo = useMockUsers ? mockUserRepo : realUserRepo;
export const adminRepo = useMockAdmin ? mockAdminRepo : realAdminRepo;
export const notificationRepo = useMockNotifications ? mockNotificationRepo : realNotificationRepo;

// Re-export DEMO_USER_ID so call sites can swap '@jobmarket/mock' → '@/lib/repos'
// without touching the demo-user import. Real repos don't need it; mock fallbacks
// still do.
export { DEMO_USER_ID } from '@jobmarket/mock';

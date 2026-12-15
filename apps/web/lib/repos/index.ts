import {
  jobRepo as mockJobRepo,
  userRepo as mockUserRepo,
  notificationRepo as mockNotificationRepo,
} from '@jobmarket/mock';
import { jobRepo as realJobRepo } from './jobRepo.real';
import { userRepo as realUserRepo } from './userRepo.real';
import { notificationRepo as realNotificationRepo } from './notificationRepo.real';

// Flip with NEXT_PUBLIC_USE_MOCK_* to keep the seeded fixtures during local
// dev (offline, Supabase down, debugging). Mirrors NEXT_PUBLIC_USE_MOCK_AUTH.
// Gated on NODE_ENV so a stray flag in a production build can't serve fake data
// (or mask a real backend) — statically eliminated at `next build`.
const mocksAllowed = process.env.NODE_ENV !== 'production';
const useMockJobs = mocksAllowed && process.env.NEXT_PUBLIC_USE_MOCK_JOBS === 'true';
const useMockUser = mocksAllowed && process.env.NEXT_PUBLIC_USE_MOCK_USER === 'true';
const useMockNotifications =
  mocksAllowed && process.env.NEXT_PUBLIC_USE_MOCK_NOTIFICATIONS === 'true';

export const jobRepo = useMockJobs ? mockJobRepo : realJobRepo;
export const userRepo = useMockUser ? mockUserRepo : realUserRepo;
export const notificationRepo = useMockNotifications ? mockNotificationRepo : realNotificationRepo;

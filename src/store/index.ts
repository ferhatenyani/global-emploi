import type { JobStore } from './JobStore';
import { LocalJsonJobStore } from './LocalJsonJobStore';
import { SupabaseJobStore } from './SupabaseJobStore';
import { config } from '../config';

/**
 * Single place that decides which JobStore the pipeline uses, driven by env
 * (JOB_STORE). This is the ONE switch a colleague flips to go from local JSON
 * to Supabase — see JobStore.ts for the full swap checklist.
 */
export function createJobStore(): JobStore {
  switch (config.store.kind) {
    case 'supabase':
      // Constructor throws if URL/service-role key are missing, so
      // misconfiguration fails loudly rather than silently dropping data.
      return new SupabaseJobStore({
        url: config.store.supabaseUrl ?? '',
        serviceRoleKey: config.store.supabaseServiceRoleKey ?? '',
      });
    case 'local':
    default:
      return new LocalJsonJobStore(config.store.localPath);
  }
}

export type { JobStore, UpsertResult, ExpireResult, IngestionRunRecord } from './JobStore';
export { UpsertPartialError } from './JobStore';

import { config } from '../../config';
import { createLogger } from '../../util/logger';
import { getJson } from '../../util/http';
import type { RemoteOKJob } from './types';

const log = createLogger('remoteok:client');

const API_URL = 'https://remoteok.com/api';

/**
 * RemoteOK client. No auth, but the API returns 403 without a browser-like
 * User-Agent, so we send one. The response is a flat array whose FIRST element
 * is a legal/attribution object (no id/position) — we drop it and keep only real
 * job entries. No pagination: one GET returns the latest ~100 listings.
 */
export class RemoteOKClient {
  async fetchAll(): Promise<RemoteOKJob[]> {
    const raw = await getJson<unknown[]>(API_URL, {
      logger: log,
      headers: { 'User-Agent': config.remoteok.userAgent, Accept: 'application/json' },
    });

    const jobs = (Array.isArray(raw) ? raw : []).filter(
      (e): e is RemoteOKJob =>
        typeof e === 'object' && e !== null && 'id' in e && 'position' in e,
    );
    log.info(`-> ${jobs.length} jobs (dropped ${(Array.isArray(raw) ? raw.length : 0) - jobs.length} non-job element)`);
    return jobs;
  }
}

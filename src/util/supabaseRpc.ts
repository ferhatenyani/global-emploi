/**
 * Tiny PostgREST RPC client over `fetch` — the same transport SupabaseJobStore
 * uses (plain REST, no Supabase SDK, keeping the pipeline dependency-light), but
 * shared so the notification worker can reuse it. Built on requestWithRetry so
 * transient 5xx/429/network blips are ridden out like the rest of the pipeline.
 *
 * Every call hits a SECURITY DEFINER function granted to service_role, so this
 * MUST run with the service-role key (server-side only — never ship it to a
 * browser).
 */
import { requestWithRetry } from './http';
import type { Logger } from './logger';

export interface SupabaseRpcConfig {
  url: string;
  serviceRoleKey: string;
  logger?: Logger;
}

/**
 * Optional per-call overrides for the underlying requestWithRetry. Omitted =
 * today's defaults (30s per-attempt timeout, env HTTP_MAX_RETRIES or 8). Used to
 * give the heavy upsert_jobs call a longer timeout + fewer retries.
 */
export interface RpcOptions {
  timeoutMs?: number;
  retries?: number;
}

export interface RpcClient {
  /** Call a Postgres function via PostgREST RPC and return its JSON result. */
  rpc<T>(fn: string, params?: Record<string, unknown>, opts?: RpcOptions): Promise<T>;
}

export function createRpcClient(config: SupabaseRpcConfig): RpcClient {
  if (!config.url) throw new Error('createRpcClient: SUPABASE_URL is required.');
  if (!config.serviceRoleKey) {
    throw new Error('createRpcClient: SUPABASE_SERVICE_ROLE_KEY is required (server-side only).');
  }
  const restUrl = `${config.url.replace(/\/+$/, '')}/rest/v1`;
  // Key is sent only in headers — never logged.
  const headers = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    'Content-Type': 'application/json',
  };

  return {
    async rpc<T>(fn: string, params: Record<string, unknown> = {}, opts: RpcOptions = {}): Promise<T> {
      // Thread per-call timeout/retries through to requestWithRetry. When opts
      // omits a field it stays undefined, so requestWithRetry applies its own
      // default — existing callers (no opts) keep today's behavior exactly.
      const res = await requestWithRetry(`${restUrl}/rpc/${fn}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
        logger: config.logger,
        timeoutMs: opts.timeoutMs,
        retries: opts.retries,
      });
      // A void-returning function answers 204 with no body; everything we call
      // returns a value, but guard anyway so an empty body parses to null.
      const text = await res.text();
      return (text ? JSON.parse(text) : null) as T;
    },
  };
}

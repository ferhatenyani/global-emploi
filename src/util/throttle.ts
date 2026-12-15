/**
 * Token-bucket rate limiter. Used by the source clients (ATS, Himalayas, Jobicy,
 * Arbeitnow) and the notify worker to stay under per-API request ceilings.
 * `acquire()` resolves when a request is allowed.
 */
export class RateLimiter {
  private readonly intervalMs: number;
  private readonly maxPerInterval: number;
  private timestamps: number[] = [];

  constructor(maxPerInterval: number, intervalMs = 60_000) {
    this.maxPerInterval = Math.max(1, maxPerInterval);
    this.intervalMs = intervalMs;
  }

  async acquire(): Promise<void> {
    // Drop timestamps outside the sliding window.
    const now = Date.now();
    this.timestamps = this.timestamps.filter((t) => now - t < this.intervalMs);
    if (this.timestamps.length < this.maxPerInterval) {
      this.timestamps.push(now);
      return;
    }
    // Wait until the oldest timestamp leaves the window, then retry.
    const oldest = this.timestamps[0]!;
    const waitMs = this.intervalMs - (now - oldest) + 5;
    await sleep(waitMs);
    return this.acquire();
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

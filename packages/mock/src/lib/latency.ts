// Simulate a small network roundtrip so loading states are visible during dev.
// The 80ms default is below the perception threshold for "instant" but still
// visible enough to test skeleton/empty/error states.
export function delay<T>(payload: T, ms = 80): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(payload), ms));
}

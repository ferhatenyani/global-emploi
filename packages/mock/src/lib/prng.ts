// Tiny seeded PRNG (Mulberry32). Stable across reloads so the mock universe
// looks the same every time the apps are opened — which matters for screenshots,
// QA and the future Supabase swap.
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed: number) {
  const rand = mulberry32(seed);
  return {
    next: rand,
    int: (min: number, max: number): number => Math.floor(rand() * (max - min + 1)) + min,
    pick: <T>(arr: readonly T[]): T => {
      if (arr.length === 0) throw new Error('pick from empty array');
      return arr[Math.floor(rand() * arr.length)]!;
    },
    pickN: <T>(arr: readonly T[], n: number): T[] => {
      const copy = arr.slice();
      const out: T[] = [];
      const take = Math.min(n, copy.length);
      for (let i = 0; i < take; i++) {
        const idx = Math.floor(rand() * copy.length);
        out.push(copy.splice(idx, 1)[0]!);
      }
      return out;
    },
    chance: (p: number): boolean => rand() < p,
  };
}

export type Rng = ReturnType<typeof makeRng>;

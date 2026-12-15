'use client';

import { useEffect, useState } from 'react';

/*
 * useLowEndDevice — one shared "should I keep the fancy motion?" signal.
 *
 * Combines four heuristics, any of which flips the switch to "low-end":
 *   1. prefers-reduced-motion (user pref)
 *   2. navigator.hardwareConcurrency <= 4 (dual/quad core = phones / cheap laptops)
 *   3. navigator.deviceMemory   <= 4 (≤4 GB RAM — mid-tier Android floor)
 *   4. connection.saveData      = true (data-saver mode)
 *
 * The hook returns `{ isLowEnd, prefersReducedMotion }` separately so
 * consumers can pick their granularity:
 *   – reveal / ticker: bail on `isLowEnd` (aggressive)
 *   – hero video:      bail on `prefersReducedMotion`, downscale on `isLowEnd`
 *
 * SSR-safe: returns `false / false` on the server, updates on mount. Callers
 * that render structurally-different trees per branch should still gate on a
 * `mounted` flag to avoid hydration mismatch.
 */

interface NetworkInformation {
  saveData?: boolean;
}
interface NavigatorWithNI extends Navigator {
  connection?: NetworkInformation;
  deviceMemory?: number;
}

export interface LowEndSignal {
  isLowEnd: boolean;
  prefersReducedMotion: boolean;
}

function readSignal(): LowEndSignal {
  if (typeof window === 'undefined') return { isLowEnd: false, prefersReducedMotion: false };
  const nav = navigator as NavigatorWithNI;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coreLow = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4;
  const memLow  = typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 4;
  const saveData = nav.connection?.saveData === true;
  return {
    isLowEnd: prefersReducedMotion || coreLow || memLow || saveData,
    prefersReducedMotion,
  };
}

export function useLowEndDevice(): LowEndSignal {
  const [signal, setSignal] = useState<LowEndSignal>({ isLowEnd: false, prefersReducedMotion: false });

  useEffect(() => {
    void Promise.resolve().then(() => setSignal(readSignal()));
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setSignal(readSignal());
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return signal;
}

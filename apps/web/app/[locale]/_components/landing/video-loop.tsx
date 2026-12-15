'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLowEndDevice } from './use-low-end-device';

/*
 * VideoLoop — the runtime replacement for CompositionPlayer.
 *
 * Why we moved off @remotion/player on the landing page:
 *   Remotion's <Player /> is designed for INTERACTIVE / LIVE compositions
 *   (scrubbing, timeline editing). On a static hero loop it burns ~85 KB gz
 *   at parse + CPU every single frame doing React reconciliation for animated
 *   props. A pre-rendered MP4 loop played by the browser's native <video>
 *   decoder is orders of magnitude cheaper — the whole thing gets punted to
 *   hardware video decoders on every modern phone.
 *
 * Behaviour:
 *   – Renders <video autoPlay muted loop playsInline preload="metadata">
 *     with an MP4 source (WEBM as an optional companion for smaller size).
 *   – IntersectionObserver pauses when off-screen; document-visibility pauses
 *     when the tab blurs. Both matter on battery.
 *   – On error (asset missing — e.g. dev before `pnpm render:videos`) OR on
 *     `prefersReducedMotion`, renders the passed-in `fallback` node instead.
 *
 * The MP4/WEBM files are produced by the render scripts in package.json
 * (`pnpm render:videos`) from the Remotion sources in app/_remotion/*.
 */

interface VideoLoopProps {
  src: string;
  srcWebm?: string;
  poster?: string;
  fallback: ReactNode;
}

export function VideoLoop({
  src,
  srcWebm,
  poster,
  fallback,
}: VideoLoopProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [errored, setErrored] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { prefersReducedMotion } = useLowEndDevice();

  useEffect(() => {
    void Promise.resolve().then(() => setMounted(true));
  }, []);

  // Pause when off-screen / tab hidden. Both listeners cost ~zero when
  // idle and the pause frees the hardware decoder for the rest of the page.
  useEffect(() => {
    if (!mounted || errored || prefersReducedMotion) return;
    const wrap = wrapperRef.current;
    const vid = videoRef.current;
    if (!wrap || !vid) return;

    let inView = false;
    const play = () => {
      if (inView && document.visibilityState === 'visible') {
        vid.play().catch(() => {
          /* autoplay policies vary; muted+playsInline should always allow it */
        });
      } else {
        vid.pause();
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry?.isIntersecting ?? false;
        play();
      },
      { threshold: 0.15 },
    );
    io.observe(wrap);
    const onVis = () => play();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [mounted, errored, prefersReducedMotion]);

  // The "skip video, show fallback" branches:
  //   – reduced-motion (user pref, non-negotiable)
  //   – errored (asset missing in dev before render script has run)
  const useFallback = prefersReducedMotion || errored;

  return (
    <div ref={wrapperRef} className="absolute inset-0">
      {useFallback ? (
        fallback
      ) : (
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster={poster}
          onError={() => setErrored(true)}
          suppressHydrationWarning
        >
          {srcWebm ? <source src={srcWebm} type="video/webm" /> : null}
          <source src={src} type="video/mp4" />
        </video>
      )}
    </div>
  );
}

import { Composition } from 'remotion';
import { RythmeComposition, RYTHME_DURATION, RYTHME_FPS } from './compositions/RythmeComposition';
import { AccessComposition, ACCESS_DURATION, ACCESS_FPS } from './compositions/AccessComposition';

/*
 * Remotion Root — registers every composition the CLI can render.
 *
 * Composition ids referenced from apps/web/package.json render scripts:
 *   – `rythme` → public/videos/rythme.mp4  (hero loop)
 *   – `access` → public/videos/access.mp4  (closing loop)
 *
 * Both are authored at 16:9 (1920×1080). CSS `object-cover` on the
 * <video> element crops to whichever aspect the container asks for at
 * each breakpoint (4:5 mobile, 1:1 tablet, 16:9 desktop).
 *
 * NOTE ON SIZE: 1920×1080 is intentional. Pre-rendered video does not pay
 * per-frame React reconciliation cost, so we can afford the pixels. The
 * H.264 encoder in the render script keeps the output ~1-2 MB at CRF 22.
 */
export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="rythme"
        component={RythmeComposition}
        durationInFrames={RYTHME_DURATION}
        fps={RYTHME_FPS}
        width={1920}
        height={1080}
      />
      <Composition
        id="access"
        component={AccessComposition}
        durationInFrames={ACCESS_DURATION}
        fps={ACCESS_FPS}
        width={1920}
        height={1080}
      />
    </>
  );
};

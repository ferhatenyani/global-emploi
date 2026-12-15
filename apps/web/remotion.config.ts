import { Config } from '@remotion/cli/config';

/*
 * Remotion render config for the landing-page loops.
 *
 * The MP4s produced go into `public/videos/` and are served as static assets
 * by Next. They are loop-safe: the compositions end on the same colour they
 * begin so browser `<video loop>` wraps invisibly.
 */

Config.setVideoImageFormat('jpeg');
Config.setPixelFormat('yuv420p'); // widest hardware-decoder compatibility
Config.setCodec('h264');
Config.setCrf(22); // ~visually lossless, ~1-2 MB per short loop
Config.setConcurrency(null); // let Remotion pick — usually cores-1

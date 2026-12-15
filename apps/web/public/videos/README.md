# Landing-page video loops

These files are **pre-rendered** from the Remotion sources in
`apps/web/app/_remotion/`. They replace the runtime `@remotion/player` we
used to ship on the landing page — the browser's native `<video>` decoder
is orders of magnitude cheaper on low-end devices.

## Producing the assets

From `apps/web/`:

```bash
pnpm render:videos       # MP4 (both)
pnpm render:rythme:webm  # optional smaller WEBM
pnpm render:access:webm
```

`pnpm render:videos` renders both compositions at 1920×1080 H.264, CRF 22.
Expected size: ~1–2 MB per file.

## What each asset is for

- `rythme.mp4` / `.webm` — hero panel loop (RythmeComposition)
- `access.mp4` / `.webm` — closing panel loop (AccessComposition)
- `*.jpg` (optional) — poster frame served before playback starts.
  Produce with: `pnpm remotion still remotion/index.ts rythme public/videos/rythme.jpg`

## Fallback path

`VideoLoop` handles a missing file gracefully — `<video onError>` swaps
to the static `ReducedFallback` panel. So dev works even before the first
render; just don't ship prod without running `pnpm render:videos`.

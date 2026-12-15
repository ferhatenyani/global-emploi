import type { MetadataRoute } from 'next';

// PWA manifest. Next serves this at /manifest.webmanifest and auto-links it
// from <head>. The purpose 'maskable' matches what realfavicongenerator emits
// for adaptive icons on Android.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'GlobalEmploi',
    short_name: 'GlobalEmploi',
    description: 'Offres remote pour la région MENA.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAFAFC',
    theme_color: '#FAFAFC',
    icons: [
      {
        src: '/web-app-manifest-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/web-app-manifest-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

import { ImageResponse } from 'next/og';

// Next auto-uses this as the site-wide OG image and injects the reference into
// <head>. Rendered at request time via Satori (a flexbox-only subset of CSS)
// so no static image file to maintain. Per-route overrides can drop their own
// opengraph-image.tsx alongside their page.tsx.
export const runtime = 'edge';
export const alt = 'GlobalEmploi — un job remote depuis l’Algérie';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          padding: '80px',
          background: '#0A0A0B',
          fontFamily: 'sans-serif',
          color: '#F5F5F7',
        }}
      >
        <div
          style={{
            fontSize: 22,
            fontWeight: 500,
            letterSpacing: 4,
            textTransform: 'uppercase',
            color: '#8E8E93',
          }}
        >
          GlobalEmploi
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              fontSize: 120,
              fontWeight: 700,
              letterSpacing: -4,
              lineHeight: 1,
            }}
          >
            Un job remote.
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              fontSize: 80,
              fontWeight: 400,
              letterSpacing: -2,
              lineHeight: 1,
              color: '#AEAEB2',
            }}
          >
            Depuis l’Algérie<span style={{ color: '#1A88FF' }}>.</span>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            fontSize: 22,
            color: '#636366',
          }}
        >
          <span>Offres remote agrégées · MENA</span>
          <span>globalemploi.com</span>
        </div>
      </div>
    ),
    { ...size },
  );
}

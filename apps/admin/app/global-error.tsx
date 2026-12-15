'use client';

export default function AdminGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="fr">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0A0A0B',
          color: '#F5F5F7',
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif',
          padding: '2rem',
        }}
      >
        <div style={{ maxWidth: 420, width: '100%' }}>
          <p
            style={{
              margin: 0,
              fontSize: 11,
              textTransform: 'uppercase',
              letterSpacing: '0.12em',
              color: '#8E8E93',
            }}
          >
            Admin
          </p>
          <h1
            style={{
              margin: '10px 0 4px',
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: '-0.01em',
            }}
          >
            Erreur critique / Critical error
          </h1>
          <p style={{ margin: 0, fontSize: 14, color: '#AEAEB2', lineHeight: 1.5 }}>
            Le back-office n&apos;a pas pu démarrer. Rechargez la page pour réessayer.
            <br />
            The admin app failed to start. Reload the page to try again.
          </p>
          {error?.digest ? (
            <p style={{ marginTop: 12, fontSize: 11, color: '#636366', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
              digest: {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => reset()}
            style={{
              marginTop: 20,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: 40,
              padding: '0 18px',
              border: 0,
              borderRadius: 8,
              background: '#0A84FF',
              color: '#FFFFFF',
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Recharger / Reload
          </button>
        </div>
      </body>
    </html>
  );
}

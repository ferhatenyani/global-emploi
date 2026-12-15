// Re-export the backend canonical schema verbatim so the frontend cannot drift
// from what the ingestion pipeline produces. Source of truth: /src/types.ts.
export * from '../../../src/types';

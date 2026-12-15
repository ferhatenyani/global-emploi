import next from 'eslint-config-next';
import nextCwv from 'eslint-config-next/core-web-vitals';

export default [
  { ignores: ['.next/**', 'node_modules/**', 'out/**', 'public/**', 'remotion-src/**'] },
  ...next,
  ...nextCwv,
];

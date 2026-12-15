import type { Config } from 'tailwindcss';
import preset from '../../packages/ui/src/tokens/tailwind-preset';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
  presets: [preset as unknown as Config],
};

export default config;

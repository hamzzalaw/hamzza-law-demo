import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: '#0B1F3A',
        navy2: '#14283F',
        gold: '#C8A24A',
        gold2: '#E2C583',
        paper: '#F7F4EC',
        ink: '#12233B',
        ok: '#21865B',
        warn: '#E5A52B',
        danger: '#C74747',
      },
      fontFamily: {
        sans: ['Cairo', 'Tajawal', 'Segoe UI', 'system-ui', 'sans-serif'],
        display: ['Amiri', 'serif'],
      },
    },
  },
  plugins: [],
};
export default config;

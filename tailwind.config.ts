import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-elevated)',
        subtle: 'var(--border-subtle)',
        strong: 'var(--border-strong)',
        ink: {
          DEFAULT: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          muted: 'var(--text-muted)',
        },
        prism: {
          indigo: '#4F46E5',
          cyan: '#22D3EE',
          starlight: '#E0F2FE',
        },
      },
      boxShadow: {
        prism: '0 0 24px -4px rgba(34, 211, 238, 0.25), 0 8px 24px -6px rgba(79, 70, 229, 0.2)',
      },
    },
  },
  plugins: [],
};

export default config;

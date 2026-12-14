/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontSize: {
        xs: ['calc(12px * var(--sf-font-scale, 1))', { lineHeight: '1.45' }],
        sm: ['calc(14px * var(--sf-font-scale, 1))', { lineHeight: '1.45' }],
        base: ['calc(16px * var(--sf-font-scale, 1))', { lineHeight: '1.5' }],
        lg: ['calc(18px * var(--sf-font-scale, 1))', { lineHeight: '1.5' }],
        xl: ['calc(20px * var(--sf-font-scale, 1))', { lineHeight: '1.4' }],
      },
      colors: {
        studio: {
          bg: '#f5f5f7',
          sidebar: '#f2f3f6',
          panel: '#ffffff',
          surface: '#f4f5f8',
          hover: '#eceef2',
          border: '#e5e7ec',
          ink: '#18181b',
          muted: '#6e717a',
          accent: '#2563eb',
          accentHover: '#1d4ed8',
        },
      },
      boxShadow: {
        '2xs': '0 1px 2px rgba(15, 23, 42, 0.04)',
        card: '0 1px 2px rgba(16, 24, 40, 0.04), 0 1px 3px rgba(16, 24, 40, 0.06)',
        pill: '0 1px 2px rgba(16, 24, 40, 0.07)',
        dock: '0 -4px 24px rgba(15, 23, 42, 0.05)',
      },
    },
  },
  plugins: [],
};

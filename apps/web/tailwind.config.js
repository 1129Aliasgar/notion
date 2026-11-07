const path = require('path');

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    path.join(__dirname, 'src/**/*.{js,ts,jsx,tsx}'),
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        notion: {
          50: '#fbfbfa',
          100: '#f4f4f2',
          150: '#efefed',
          200: '#e6e6e3',
          300: '#d5d5d1',
          400: '#adada7',
          500: '#83837c',
          600: '#64645e',
          700: '#4a4a45',
          800: '#343431',
          850: '#2a2a27',
          900: '#202020',
          950: '#191918',
        },
        accent: {
          DEFAULT: '#4f46e5',
          soft: '#eef2ff',
          dark: '#6366f1',
        },
      },
      fontFamily: {
        sans: [
          'ui-sans-serif',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Inter',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
        mono: ['"SFMono-Regular"', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 2px rgba(15, 15, 15, 0.04), 0 4px 16px rgba(15, 15, 15, 0.06)',
        pop: '0 8px 32px rgba(15, 15, 15, 0.16), 0 2px 8px rgba(15, 15, 15, 0.08)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(0.97)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 160ms ease-out',
        'scale-in': 'scale-in 140ms ease-out',
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', '"Segoe UI"', 'system-ui', 'sans-serif'],
        display: ['"Fraunces Variable"', 'Fraunces', 'Georgia', 'serif'],
      },
      colors: {
        // Editorial sport palette: warm cream paper, deep ink, solar orange, pitch green
        cream: {
          50: '#fcf8f0',
          100: '#f6efe2',
          200: '#eee3cf',
          300: '#e0d0b4',
          400: '#cdb794',
        },
        ink: {
          DEFAULT: '#17150f',
          400: '#8b8170',
          500: '#6e6553',
          600: '#544c3d',
          700: '#3d372b',
          800: '#2b261d',
          900: '#1b1812',
          950: '#12100b',
        },
        solar: {
          50: '#fef4ea',
          100: '#fde4cd',
          200: '#fbc79c',
          300: '#f8a15f',
          400: '#f6833a',
          500: '#ee6a1c',
          600: '#d5530e',
          700: '#ad400d',
          800: '#87320d',
        },
        pitch: {
          50: '#eef7f1',
          100: '#d5eddd',
          200: '#abd9bd',
          300: '#78bd97',
          400: '#429c6a',
          500: '#217a4d',
          600: '#166140',
          700: '#114c34',
          800: '#0d3b29',
        },
        // Legacy accents still used by older pages and dashboard components
        flame: {
          50: '#fff7ed',
          100: '#ffedd5',
          400: '#fb923c',
          500: '#f97316',
          600: '#ea580c',
          700: '#c2410c',
        },
        volt: {
          200: '#d9f99d',
          300: '#bef264',
          400: '#a3e635',
          500: '#84cc16',
          600: '#65a30d',
        },
        // Darken slate-400 slightly so muted helper text keeps AA contrast on white
        slate: {
          400: '#64748b',
        },
        // Use the AA-compliant green for emerald-600 (white text on it passes 4.5:1)
        emerald: {
          600: '#047857',
        },
      },
      boxShadow: {
        soft: '0 4px 24px -8px rgba(23, 21, 15, 0.08)',
        card: '0 1px 2px rgba(23, 21, 15, 0.05), 0 10px 28px -18px rgba(23, 21, 15, 0.18)',
        glow: '0 18px 44px -22px rgba(238, 106, 28, 0.55), 0 8px 20px -12px rgba(23, 21, 15, 0.18)',
        'glow-flame': '0 16px 40px -18px rgba(238, 106, 28, 0.55)',
      },
    },
  },
  plugins: [],
};

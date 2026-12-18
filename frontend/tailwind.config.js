/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#ecfdf5',
          100: '#d1fae5',
          400: '#34d399',
          500: '#10b981',
          600: '#059669',
          700: '#047857',
        },
        accent: {
          400: '#38bdf8',
          500: '#0ea5e9',
        },
        obsidian: {
          900: '#0d131f',
          950: '#070b12',
        },
      },
      boxShadow: {
        glow: '0 10px 30px -10px rgba(16, 185, 129, 0.35)',
      },
    },
  },
  plugins: [],
};

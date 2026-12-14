/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',   // ← ativa modo escuro via classe "dark" no <html>
  theme: {
    extend: {
      colors: {
        primary: {
          50:  '#eff6ff',
          100: '#dbeafe',
          500: '#3b82f6',
          600: '#2563eb',
          700: '#1d4ed8',
          800: '#1e40af',
          900: '#1e3a8a',
        },
        delta: {
          blue:  '#1d4ed8',
          dark:  '#0f172a',
          gray:  '#64748b',
        }
      }
    }
  },
  plugins: []
};

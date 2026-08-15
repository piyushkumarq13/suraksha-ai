/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Deep navy/slate base — urgent but trustworthy
        base: {
          50: '#f4f6f9',
          100: '#e6eaf0',
          200: '#c8d1de',
          300: '#9fb0c4',
          400: '#6f88a3',
          500: '#4d6b89',
          600: '#3b5670',
          700: '#30445c',
          800: '#1d2f42',
          900: '#14202e',
          950: '#0b131d',
        },
        // Strong alert red for severity
        alert: {
          50: '#fef3f2',
          100: '#fde5e3',
          200: '#fbc7c4',
          300: '#f9a8a2',
          400: '#f47d74',
          500: '#e85449',
          600: '#d6332d',
          700: '#b42520',
          800: '#93221f',
          900: '#7a211f',
        },
        amber: {
          50: '#fffbeb',
          100: '#fef3c7',
          200: '#fde68a',
          300: '#fcd34d',
          400: '#fbbf24',
          500: '#f59e0b',
          600: '#d97706',
          700: '#b45309',
          800: '#92400e',
          900: '#78350f',
        },
        // Calm teal/green for resolved / safe states
        safe: {
          50: '#f0fdf7',
          100: '#dcfce9',
          200: '#bbf7d6',
          300: '#86efb8',
          400: '#4ade8f',
          500: '#22c56e',
          600: '#16a34a',
          700: '#15803d',
          800: '#166534',
          900: '#14532d',
        },
        teal: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          200: '#99f6e4',
          300: '#5eead4',
          400: '#2dd4bf',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
          800: '#115e59',
          900: '#134e4a',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
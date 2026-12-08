/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        parchment: '#F5F0E6',
        paper: '#FFFDF6',
        olive: {
          DEFAULT: '#343F2E',
          deep: '#273022',
          soft: '#46533F',
        },
        terracotta: {
          DEFAULT: '#B96343',
          hover: '#A35133',
          ink: '#964427',
        },
        sand: { DEFAULT: '#C39C77', light: '#D2AD88' },
        sage: '#78866B',
        hairline: '#D8CDBB',
        muted: '#756B5C',
      },
      fontFamily: {
        display: ['"Fraunces"', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        paper: '0 1px 2px rgba(52, 63, 46, 0.06)',
        ticket: '0 2px 6px rgba(52, 63, 46, 0.08)',
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: { relative: true, files: ['./index.html', './src/**/*.{ts,tsx}'] },
  theme: {
    extend: {
      colors: {
        face: '#c0c0c0',
        hi: '#ffffff',
        lo: '#808080',
        dk: '#0a0a0a',
        navy: '#000080',
        desk: '#008080',
        sel: '#000080',
      },
      fontFamily: {
        px: ['"Pixelify Sans"', 'monospace'],
        ui: ['"Trebuchet MS"', 'Verdana', 'system-ui', 'sans-serif'],
        ps: ['"Times New Roman"', 'Times', 'serif'],
      },
    },
  },
  plugins: [],
}

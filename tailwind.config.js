/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // hover: styles only on devices that can hover: on iPhone a tap left the hover
  // style stuck and Safari could take the first tap for a hover, not a click
  future: { hoverOnlyWhenSupported: true },
  theme: { extend: {} },
  plugins: []
};

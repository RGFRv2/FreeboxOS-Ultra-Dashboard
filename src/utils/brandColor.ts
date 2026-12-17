// Backgrounds a device logo is drawn on: device list tile (active #252525, inactive #1a1a1a),
// network map card (#0b0b0b at 90% over the #050505 page), repeater card (#110e1c),
// logo editor preview (black at 30% over the #151515 dialog).
export const LOGO_BACKGROUNDS = ['#252525', '#1a1a1a', '#0a0a0a', '#110e1c', '#0f0f0f'];

// WCAG 2.x minimum contrast for graphical objects (success criterion 1.4.11).
export const MIN_LOGO_CONTRAST = 3;

function channels(hex: string): [number, number, number] {
  const value = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1];
  if (!value) throw new Error('Invalid color: ' + hex);
  return [0, 2, 4].map(i => parseInt(value.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex(rgb: number[]) {
  return '#' + rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function relativeLuminance(hex: string) {
  const [r, g, b] = channels(hex).map(c => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string) {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// Mixes a color toward white, from 0 (unchanged) to 1 (white).
export function mixWithWhite(hex: string, amount: number) {
  return toHex(channels(hex).map(c => c + (255 - c) * Math.min(1, Math.max(0, amount))));
}

// The brand color itself when it stands out on every background, otherwise the least
// lightened version of it that reaches the minimum contrast on all of them.
export function readableLogoColor(hex: string, backgrounds = LOGO_BACKGROUNDS, min = MIN_LOGO_CONTRAST) {
  for (let step = 0; step <= 100; step++) {
    const color = mixWithWhite(hex, step / 100);
    if (backgrounds.every(background => contrastRatio(color, background) >= min)) return color;
  }
  return '#FFFFFF';
}

/**
 * Colour helpers. The heatmap uses Viridis — perceptually uniform, monotonic in lightness and
 * readable for the common forms of colour-vision deficiency. Keyword series use the
 * Okabe–Ito palette, designed to be distinguishable by colour-blind viewers.
 */

// 9 evenly spaced Viridis stops (from matplotlib's reference implementation).
const VIRIDIS = [
  '#440154',
  '#472d7b',
  '#3b528b',
  '#2c728e',
  '#21918c',
  '#28ae80',
  '#5ec962',
  '#addc30',
  '#fde725',
];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

/** Viridis colour for t in [0, 1]. We run it light-to-dark (reversed) so 0 is pale. */
export function viridis(t: number): string {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const pos = (1 - x) * (VIRIDIS.length - 1);
  const i = Math.floor(pos);
  const f = pos - i;
  const a = hexToRgb(VIRIDIS[i]!);
  const b = hexToRgb(VIRIDIS[Math.min(i + 1, VIRIDIS.length - 1)]!);
  return rgbToHex([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
}

/** Log scale, because publication counts are heavily skewed. */
export function intensity(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.log1p(value) / Math.log1p(max);
}

/** WCAG relative luminance; used to pick black or white text on a cell. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function textOn(hex: string): '#0b1020' | '#ffffff' {
  return luminance(hex) > 0.22 ? '#0b1020' : '#ffffff';
}

export const SERIES_COLORS = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#D55E00', '#56B4E9'];

export function seriesColor(i: number): string {
  return SERIES_COLORS[i % SERIES_COLORS.length]!;
}

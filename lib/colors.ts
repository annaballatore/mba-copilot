/**
 * Colour helpers for diagrams: a class's colour plus neighbouring shades, so the steps of a
 * diagram don't all look the same. Free of React and Next.js imports so `node --test` runs
 * it directly.
 */

function toRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? [...clean].map((c) => c + c).join('') : clean;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  const part = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return toHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

/** `hex` mixed with black (`amount` 0..1), for text and borders. */
export function darken(hex: string, amount: number): string {
  const [r, g, b] = toRgb(hex);
  return toHex(r * (1 - amount), g * (1 - amount), b * (1 - amount));
}

/**
 * The colour for the `index`-th item of a diagram: the class's own colour first, then the
 * hue turns a little further for each item (a quarter turn every four items), at a steady
 * strength so every shade stays readable with white text.
 */
export function accentFor(hex: string, index: number): string {
  const [h, s, l] = toHsl(hex);
  return fromHsl(h + (index % 8) * 32, Math.min(Math.max(s, 0.55), 0.8), Math.min(Math.max(l, 0.32), 0.45));
}

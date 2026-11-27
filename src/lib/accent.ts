// Account accent: the signed-in person's color drives every accent (pure; unit tested).
// WCAG relative luminance/contrast pick a readable foreground for filled buttons and a link color that
// stays readable on white (very light colors are darkened toward ink).
export const FALLBACK_ACCENT = "#3b7bf6";
export const DARK_FG = "#1d1b2e";
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function parseHex(hex: string): [number, number, number] | null {
  if (!HEX.test(hex)) return null;
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

const toHex = (rgb: number[]) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

export function luminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/**
 * Foreground for a filled accent (bold 16px+ labels and the + glyph): white while it keeps >= 3:1
 * (WCAG large text / UI), so saturated mid colors keep white text; otherwise dark ink.
 */
export function accentFg(bg: string): string {
  return contrast(bg, "#ffffff") >= 3 ? "#fff" : DARK_FG;
}

/** Link/text color on white: the accent itself if it reaches 4.5:1, else mixed toward ink until it does. */
export function accentInk(hex: string): string {
  const rgb = parseHex(hex), ink = parseHex(DARK_FG)!;
  if (!rgb) return DARK_FG;
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const c = toHex(rgb.map((v, i) => v + (ink[i] - v) * t));
    if (contrast(c, "#ffffff") >= 4.5) return c;
  }
  return DARK_FG;
}

/** CSS custom properties for the app root; invalid or missing colors fall back. */
export function accentVars(color: string | null | undefined): Record<string, string> {
  const c = color && parseHex(color) ? color.toLowerCase() : FALLBACK_ACCENT;
  return { "--accent": c, "--accent-fg": accentFg(c), "--accent-ink": accentInk(c) };
}

/**
 * Task owner color for a form (add sheet + task detail): --c tints the title field and --c-ink, a shade that
 * reaches 4.5:1 on white, draws its focus border and caret. Together (null) returns nothing, so CSS falls back
 * to the signed-in person's --accent / --accent-ink.
 */
export function ownerVars(color: string | null | undefined): Record<string, string> | undefined {
  if (!color || !parseHex(color)) return undefined;
  const c = color.toLowerCase();
  return { "--c": c, "--c-ink": accentInk(c) };
}

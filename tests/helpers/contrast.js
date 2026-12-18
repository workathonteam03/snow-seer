import { PALETTE, contrastRatio } from '../../src/ui/palette.js';

const rgb = (hex) => {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** `fg` painted at `alpha` over the opaque `bg`. */
export function blend(fg, bg, alpha) {
  const [f, b] = [rgb(fg), rgb(bg)];
  return hex(f.map((v, i) => v * alpha + b[i] * (1 - alpha)));
}

/**
 * Worst-case contrast of text on a Tailwind backing that may sit over the illustration's
 * snow (`PALETTE.snow`, the lightest art colour). Reads `bg-<palette>[/NN]` and
 * `text-white[/NN]` from the class list; any scrim below the backing is ignored.
 */
export function contrastOverSnow(className) {
  const bgMatch = /(?:^|\s)bg-((?:navy|ice)-\d+)(?:\/(\d+))?(?:\s|$)/.exec(className);
  const textMatch = /(?:^|\s)text-white(?:\/(\d+))?(?:\s|$)/.exec(className);
  if (!bgMatch || !textMatch) return 1;
  const surface = blend(PALETTE[bgMatch[1]], PALETTE.snow, bgMatch[2] ? Number(bgMatch[2]) / 100 : 1);
  const text = blend(PALETTE.white, surface, textMatch[1] ? Number(textMatch[1]) / 100 : 1);
  return contrastRatio(text, surface);
}

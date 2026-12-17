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

/** The hex value of a design colour token (a `PALETTE` key). */
export function tokenHex(name) {
  if (typeof name !== 'string' || name === 'ring' || !Object.hasOwn(PALETTE, name)) {
    throw new Error(`Unknown colour token: ${name}`);
  }
  return PALETTE[name];
}

/** Split a selector list on the commas that sit outside parentheses and brackets. */
function splitSelectors(list) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i += 1) {
    const ch = list[i];
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    else if (ch === ',' && depth === 0) {
      parts.push(list.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(list.slice(start));
  return parts.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/**
 * The declaration text of the first rule whose comma-separated selector list contains
 * `selector`, whitespace-normalised ('' when there is none). Handles CRLF and rules nested
 * inside `@layer` / `@media`. At-rule headers are skipped; `@keyframes` steps (`from`, `50%`) read like any
 * other rule, which no caller asks for.
 */
export function ruleBody(css, selector) {
  const text = css.replace(/\r\n?/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const wanted = selector.replace(/\s+/g, ' ').trim();
  for (const [, selectors, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (selectors.trim().startsWith('@')) continue;
    if (splitSelectors(selectors).includes(wanted)) return body.replace(/\s+/g, ' ').trim();
  }
  return '';
}

const tokenIn = (body, property) => {
  const re = new RegExp(`(?:^|;)\\s*(?:${property}):[^;]*?var\\(--color-([a-z0-9-]+)\\)`);
  return re.exec(body)?.[1] ?? null;
};

/** `{ color, background, border }`: token names parsed from `var(--color-X)`, or `null`. */
export function ruleColors(css, selector) {
  const body = ruleBody(css, selector);
  return {
    color: tokenIn(body, 'color'),
    background: tokenIn(body, 'background|background-color'),
    border: tokenIn(body, 'border-color|border'),
  };
}

/**
 * Contrast of a rule's text colour on its own background (or on `over` when it paints none).
 * Throws when the rule sets no text colour, so a test can never pass vacuously.
 */
export function classContrast(css, selector, { over = 'white' } = {}) {
  const { color, background } = ruleColors(css, selector);
  if (!color) throw new Error(`Rule ${selector} sets no text colour from a --color-* token`);
  return contrastRatio(tokenHex(color), tokenHex(background ?? over));
}

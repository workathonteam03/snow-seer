import { h } from './dom.js';

const BADGE = 'rounded border border-dashed border-navy-700 bg-ice-100 px-1.5 py-0.5 text-navy-900';

/** Placeholder label for the undecided legal form (footer and Legal notice share it). */
export const LEGAL_FORM_LABEL = 'legal form – OOD (ООД) or EOOD (ЕООД)';

/**
 * A visible stand-in for a value that is not known yet: `[VAT number – to be completed]`.
 * A label that already carries a dash note reads `[legal form – OOD or EOOD, to be completed]`.
 * Never a made-up value.
 */
export function placeholder(label) {
  const joiner = label.includes(' \u2013 ') ? ', ' : ' \u2013 ';
  return h('span', { 'data-placeholder': '', className: BADGE }, `[${label}${joiner}to be completed]`);
}

/** A text node for a known value, a placeholder for null or empty. */
export function valueOr(value, label) {
  return value == null || value === '' ? placeholder(label) : document.createTextNode(String(value));
}

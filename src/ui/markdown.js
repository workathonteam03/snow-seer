import { marked } from 'marked';
import DOMPurify from 'dompurify';

/**
 * Markdown → sanitized HTML. DOMPurify is the security boundary (Invariant 6).
 * Only the tags below survive (no images, forms, inputs or styles). Only http/https links keep their href,
 * and they open in a new tab.
 */
export const MARKDOWN_ALLOWED_TAGS = Object.freeze([
  'p',
  'br',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'em',
  'del',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);
export const MARKDOWN_ALLOWED_ATTR = Object.freeze(['href', 'title']);

const SANITIZE_CONFIG = {
  ALLOWED_TAGS: MARKDOWN_ALLOWED_TAGS,
  ALLOWED_ATTR: MARKDOWN_ALLOWED_ATTR,
  ALLOWED_URI_REGEXP: /^https?:/i,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
};

let instance;

/** A dedicated instance, so the link hook never touches the shared DOMPurify; lazy, so importing needs no window. */
function purifier() {
  if (!instance) {
    instance = DOMPurify(globalThis.window);
    instance.addHook('afterSanitizeAttributes', (node) => {
      if (node.nodeName !== 'A') return;
      if (node.hasAttribute('href')) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      } else {
        node.removeAttribute('target');
        node.removeAttribute('rel');
      }
    });
  }
  return instance;
}

export function renderMarkdownSafe(markdown) {
  return purifier().sanitize(marked.parse(String(markdown ?? ''), { async: false }), SANITIZE_CONFIG);
}

/** The app's only innerHTML assignment, and only with DOMPurify output. */
export function mountMarkdown(el, markdown) {
  el.innerHTML = renderMarkdownSafe(markdown);
}

import { marked } from 'marked';
import DOMPurify from 'dompurify';

/** Markdown → sanitized HTML. DOMPurify is the security boundary (Invariant 6). */
export function renderMarkdownSafe(markdown) {
  return DOMPurify.sanitize(marked.parse(String(markdown ?? ''), { async: false }), { USE_PROFILES: { html: true } });
}

/** The app's only innerHTML assignment, and only with DOMPurify output. */
export function mountMarkdown(el, markdown) {
  el.innerHTML = renderMarkdownSafe(markdown);
}

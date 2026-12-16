// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderMarkdownSafe, mountMarkdown } from '../src/ui/markdown.js';

describe('renderMarkdownSafe', () => {
  it('strips <script>', () => {
    const html = renderMarkdownSafe('Hello <script>alert(1)</script> world');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('alert(1)');
  });

  it('strips inline event handlers', () => {
    const html = renderMarkdownSafe('<img src="x" onerror="alert(1)">');
    expect(html).not.toMatch(/onerror/i);
  });

  it('strips javascript: hrefs', () => {
    const html = renderMarkdownSafe('[click](javascript:alert(1)) and <a href="javascript:alert(2)">x</a>');
    expect(html).not.toMatch(/javascript:/i);
  });

  it('keeps headings, bold and list items', () => {
    const html = renderMarkdownSafe('### Title\n\n**Why:**\n\n- one\n- two');
    expect(html).toContain('<h3');
    expect(html).toContain('<strong>Why:</strong>');
    expect(html).toContain('<li>one</li>');
  });

  it('mountMarkdown puts the sanitized HTML into the element', () => {
    const el = document.createElement('div');
    mountMarkdown(el, '**hi** <script>x()</script>');
    expect(el.querySelector('strong').textContent).toBe('hi');
    expect(el.querySelector('script')).toBeNull();
  });
});

// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import DOMPurify from 'dompurify';
import { renderMarkdownSafe, mountMarkdown, MARKDOWN_ALLOWED_TAGS, MARKDOWN_ALLOWED_ATTR } from '../src/ui/markdown.js';
import { buildMockExplanation } from '../src/lib/explain.js';
import { evaluateConditions } from '../src/lib/decision.js';

const render = (md) => {
  const el = document.createElement('div');
  el.innerHTML = renderMarkdownSafe(md);
  return el;
};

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

  it('removes images (markdown and raw HTML)', () => {
    expect(render('![x](https://e.com/i.png) <img src="https://e.com/j.png">').querySelector('img')).toBeNull();
  });

  it('removes forms and inputs, including task-list checkboxes', () => {
    const el = render('<form action="https://e.com"><input name="a"><button>Go</button></form>\n\n- [ ] task');
    expect(el.querySelector('form, input, button, select, textarea')).toBeNull();
    expect(el.textContent).toContain('task');
  });

  it('removes style elements and style/class/id attributes', () => {
    const html = renderMarkdownSafe('<style>body{display:none}</style>\n\n<p style="color:red" class="c" id="i">t</p>');
    expect(html).not.toMatch(/<style|display:none|style=|class=|id=/);
    expect(html).toContain('<p>t</p>');
  });

  it('removes svg, iframe, video, details and data-/aria- attributes', () => {
    const el = render('<svg><circle/></svg><iframe src="https://e.com"></iframe><video src="https://e.com/v"></video>'
      + '<details><summary>s</summary></details><p data-x="1" aria-label="l">t</p>');
    expect(el.querySelector('svg, iframe, video, details, summary')).toBeNull();
    expect(el.innerHTML).not.toMatch(/data-x|aria-label/);
  });

  it('keeps http and https links and opens them in a new tab safely', () => {
    const links = [...render('[a](https://e.com) and [b](http://e.com)').querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://e.com', 'http://e.com']);
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  it.each(['mailto:a@e.com', 'tel:+431', '/relative', '//evil.com', 'data:text/html,x'])(
    'drops href for the non-http(s) link %s but keeps the text',
    (url) => {
      const a = render(`<a href="${url}" target="_blank" rel="opener">label</a>`).querySelector('a');
      expect([a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')]).toEqual([null, null, null]);
      expect(a.textContent).toBe('label');
    },
  );

  it('overrides target and rel given in the input', () => {
    const a = render('<a href="https://x" target="_self" rel="opener">x</a>').querySelector('a');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('keeps tables, code, quotes, ordered lists and strikethrough', () => {
    const el = render('| h |\n|---|\n| c |\n\n`i`\n\n```\nblock\n```\n\n> q\n\n1. x\n\n~~d~~');
    for (const sel of ['table thead th', 'table tbody td', 'p code', 'pre code', 'blockquote', 'ol li', 'del']) {
      expect(el.querySelector(sel), sel).not.toBeNull();
    }
    expect(el.querySelector('th').textContent).toBe('h');
  });

  it('only allow-listed elements survive mixed hostile input', () => {
    const el = render('# h\n\n[a](https://e.com "t") ![i](https://e.com/i.png)\n\n<div class="d" data-a="1"><span style="x:y" aria-hidden="true">s</span>'
      + '<map><area href="https://e.com"></map><marquee onclick="x()">m</marquee></div>');
    for (const node of el.querySelectorAll('*')) {
      const tag = node.tagName.toLowerCase();
      expect(MARKDOWN_ALLOWED_TAGS).toContain(tag);
      for (const { name } of node.attributes) {
        const hookSet = tag === 'a' && node.hasAttribute('href') && (name === 'target' || name === 'rel');
        expect(hookSet || MARKDOWN_ALLOWED_ATTR.includes(name), `${tag}[${name}]`).toBe(true);
      }
    }
  });

  it('does not change the shared DOMPurify instance', () => {
    renderMarkdownSafe('[a](https://x)');
    expect(DOMPurify.sanitize('<a href="https://x">a</a>')).not.toContain('target');
  });

  it('still renders the local mock explanation', () => {
    const conditions = { date: '2026-12-17', temperatureC: -4.5, snowfallCm: 6.2, windKmh: 35, visibilityM: 800, rainMmH: 0, precipitationMm: 1.2, snowDepthCm: 92 };
    const resort = { id: 'r1', name: 'Nordkette', lat: 47.3075, lon: 11.3797, distanceKm: 4.3 };
    const html = renderMarkdownSafe(buildMockExplanation({ resort, date: '2026-12-17', conditions, decision: evaluateConditions(conditions, 'intermediate') }));
    for (const part of ['<h3', '<strong>', '<em>', '<li>', 'Nordkette']) expect(html).toContain(part);
  });
});

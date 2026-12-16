// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { renderLegalNotice, renderPrivacy } from '../src/ui/legalPages.js';
import { renderChangelogPage } from '../src/ui/changelogPage.js';
import { COMPANY } from '../src/config.js';

// The removed service name is built from parts: tests/docs.test.js bans it as a literal outside the history.
const REMOVED_SERVICE = new RegExp('snow' + 'sure', 'i');
const BUILD = { version: '1.0.0', commit: 'abc1234', date: '2026-12-16' };
const FIXTURE = [
  '# Changelog',
  '',
  'Intro text.',
  '',
  '## [Unreleased]',
  '',
  '## [1.0.0] - 2026-12-16',
  '',
  '### Added',
  '',
  '- Footer.',
  '',
  '<script>window.__pwned = true</script>',
  '',
].join('\n');

let el;
beforeEach(() => {
  document.body.innerHTML = '<div id="content"></div>';
  el = document.getElementById('content');
});

describe('renderLegalNotice', () => {
  it('shows a placeholder for every unknown registration value', () => {
    renderLegalNotice(el, COMPANY);
    const marks = [...el.querySelectorAll('[data-placeholder]')].map((m) => m.textContent);
    for (const label of ['legal form', 'street address', 'UIC', 'VAT number', 'managing director']) {
      expect(marks.some((m) => m.includes(label)), label).toBe(true);
    }
    expect(marks.every((m) => m.includes('to be completed'))).toBe(true);
    const text = el.textContent;
    for (const part of ['The Snowflow Orchestrators', 'Sofia, Bulgaria', 'Bulgarian Commercial Register', 'UIC/\u0415\u0418\u041A']) {
      expect(text, part).toContain(part);
    }
  });

  it('invents no registration number', () => {
    renderLegalNotice(el, COMPANY);
    expect(el.textContent).not.toMatch(/\d{9,}/);
  });

  it('shows a known value instead of its placeholder', () => {
    renderLegalNotice(el, { ...COMPANY, vatNumber: 'BG000' });
    expect(el.textContent).toContain('BG000');
    expect([...el.querySelectorAll('[data-placeholder]')].some((m) => m.textContent.includes('VAT number'))).toBe(false);
  });

  it('links the contact address and renders once', () => {
    renderLegalNotice(el, COMPANY);
    expect(el.querySelector('a[href^="mailto:"]').getAttribute('href')).toBe(`mailto:${COMPANY.email}`);
    const html = el.innerHTML;
    renderLegalNotice(el, COMPANY);
    expect(el.innerHTML).toBe(html);
  });
});

describe('renderPrivacy', () => {
  it('states the location use, the recipients, storage and tracking', () => {
    renderPrivacy(el, { company: COMPANY });
    const text = el.textContent;
    for (const part of ['Use my location', 'already granted', 'Open-Meteo', 'Overpass', 'address bar']) {
      expect(text, part).toContain(part);
    }
    expect(text).toMatch(/no localStorage or cookies/i);
    expect(text).toMatch(/no tracking/i);
    expect(text).not.toMatch(REMOVED_SERVICE);
    expect(text).not.toMatch(/AI explanation/i);
    expect(el.querySelectorAll('h3').length).toBeGreaterThanOrEqual(5);
    expect(el.querySelector('a[href^="mailto:"]').getAttribute('href')).toBe(`mailto:${COMPANY.email}`);
  });

  it('renders once', () => {
    renderPrivacy(el, { company: COMPANY });
    const html = el.innerHTML;
    renderPrivacy(el, { company: COMPANY });
    expect(el.innerHTML).toBe(html);
  });
});

describe('renderChangelogPage', () => {
  it('renders the notes below the page h2 and marks the running version', () => {
    renderChangelogPage(el, { markdown: FIXTURE, build: BUILD });
    expect(el.querySelector('h1')).toBeNull();
    expect(el.querySelector('h2')).toBeNull();
    expect(el.textContent).toContain('You are running v1.0.0 (abc1234, built 2026-12-16)');
    const current = el.querySelector('#release-1\\.0\\.0');
    expect(current.tagName).toBe('H3');
    expect(current.getAttribute('aria-current')).toBe('true');
    expect(el.querySelectorAll('[aria-current]')).toHaveLength(1);
    expect(el.querySelector('h4').textContent).toBe('Added');
  });

  it('strips scripts from the markdown', () => {
    renderChangelogPage(el, { markdown: FIXTURE, build: BUILD });
    expect(el.querySelector('script')).toBeNull();
    expect(window.__pwned).toBeUndefined();
  });

  it('says so when the running version has no notes', () => {
    renderChangelogPage(el, { markdown: FIXTURE, build: { ...BUILD, version: '2.0.0' } });
    expect(el.textContent).toContain('No notes for v2.0.0 yet.');
    expect(el.querySelector('[aria-current]')).toBeNull();
  });

  it('drops an empty build date from the running line', () => {
    renderChangelogPage(el, { markdown: FIXTURE, build: { version: '1.0.0', commit: 'dev', date: '' } });
    expect(el.textContent).toContain('You are running v1.0.0 (dev).');
  });

  it('renders once', () => {
    renderChangelogPage(el, { markdown: FIXTURE, build: BUILD });
    const html = el.innerHTML;
    renderChangelogPage(el, { markdown: FIXTURE, build: BUILD });
    expect(el.innerHTML).toBe(html);
  });

  it('defaults to the bundled CHANGELOG.md', () => {
    renderChangelogPage(el, { build: BUILD });
    expect(el.querySelector('#release-1\\.0\\.0')).not.toBeNull();
  });
});

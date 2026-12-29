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
  const NOT_REGISTERED = 'The Snowflow Orchestrators is not yet a registered company.';

  it('shows no placeholder and no details list while every registration value is unknown', () => {
    for (const key of ['legalForm', 'registeredAddress', 'uic', 'vatNumber', 'managingDirector']) {
      expect(COMPANY[key], key).toBeNull();
    }
    renderLegalNotice(el, COMPANY);
    const text = el.textContent;
    expect(el.querySelector('[data-placeholder]')).toBeNull();
    expect(text).not.toMatch(/to be completed/i);
    expect(text).not.toMatch(/\[[^\]]*\]/);
    expect(el.querySelector('dl')).toBeNull();
    expect(text).toContain(NOT_REGISTERED);
    for (const part of ['The Snowflow Orchestrators', 'Sofia, Bulgaria']) expect(text, part).toContain(part);
  });

  it('shows exactly the known registration rows and drops the not-registered sentence', () => {
    renderLegalNotice(el, { ...COMPANY, legalForm: 'EOOD', uic: '123456789' });
    const rows = [...el.querySelectorAll('dl > div')].map((row) => [
      row.querySelector('dt').textContent,
      row.querySelector('dd').textContent,
    ]);
    expect(rows).toEqual([
      ['Legal form', 'EOOD'],
      ['UIC/\u0415\u0418\u041A (Bulgarian Commercial Register)', '123456789'],
    ]);
    expect(el.textContent).not.toContain(NOT_REGISTERED);
    expect(el.querySelector('[data-placeholder]')).toBeNull();
  });

  it('invents no registration number', () => {
    renderLegalNotice(el, COMPANY);
    expect(el.textContent).not.toMatch(/\d{9,}/);
  });

  it('shows a known value in its row', () => {
    renderLegalNotice(el, { ...COMPANY, vatNumber: 'BG000' });
    expect(el.textContent).toContain('BG000');
    expect(el.querySelector('dl').textContent).toContain('VAT number');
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
    for (const part of [
      'Use my location',
      'already granted',
      'Open-Meteo',
      'Overpass',
      'Nominatim',
      'nearest town',
      'address bar',
      'Google Maps',
      'resort websites',
      'never your location or your search',
      'Your search (place name, coordinates, date, level and search radius) is part of the page address',
    ]) {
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

describe('section headings', () => {
  it('Legal notice and Privacy h3s use the shared .t-lg heading, not a Tailwind size', () => {
    for (const render of [() => renderLegalNotice(el, COMPANY), () => renderPrivacy(el, { company: COMPANY })]) {
      render();
      const headings = [...el.querySelectorAll('h3')];
      expect(headings.length).toBeGreaterThan(0);
      for (const h3 of headings) {
        expect(h3.classList.contains('t-lg'), h3.textContent).toBe(true);
        expect(h3.className).not.toMatch(/(^|\s)text-lg(\s|$)/);
      }
    }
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

  describe('with a release-please section on top', () => {
    const COMPARE = 'https://github.com/workathonteam03/snow-seer/compare/v1.2.0...v1.3.0';
    const RP_FIXTURE = FIXTURE.replace(
      '## [1.0.0] - 2026-12-16',
      [
        `## [1.3.0](${COMPARE}) (2026-12-20)`,
        '',
        '### Added',
        '',
        '* **ui:** text ([#73](https://github.com/workathonteam03/snow-seer/issues/73)) ([abc1234](https://github.com/workathonteam03/snow-seer/commit/abc1234))',
        '',
        '## [1.0.0] - 2026-12-16',
      ].join('\n'),
    );

    it('marks the linked heading of the running version and renders its bullets', () => {
      renderChangelogPage(el, { markdown: RP_FIXTURE, build: { ...BUILD, version: '1.3.0' } });
      const marked = el.querySelectorAll('[aria-current]');
      expect(marked).toHaveLength(1);
      expect(marked[0].tagName).toBe('H3');
      expect(marked[0].id).toBe('release-1.3.0');
      expect(marked[0].querySelector('a').getAttribute('href')).toBe(COMPARE);
      expect(marked[0].textContent.trim()).toBe('1.3.0 (2026-12-20)');
      const item = [...el.querySelectorAll('li')].find((li) => li.textContent.includes('text'));
      expect(item.innerHTML).toContain('<strong>ui:</strong>');
      const hrefs = [...item.querySelectorAll('a')].map((a) => a.getAttribute('href'));
      expect(hrefs).toEqual([
        'https://github.com/workathonteam03/snow-seer/issues/73',
        'https://github.com/workathonteam03/snow-seer/commit/abc1234',
      ]);
      expect(el.textContent).not.toContain('No notes for');
    });

    it('still marks the dated heading of an older running version', () => {
      renderChangelogPage(el, { markdown: RP_FIXTURE, build: BUILD });
      const marked = el.querySelectorAll('[aria-current]');
      expect(marked).toHaveLength(1);
      expect(marked[0].id).toBe('release-1.0.0');
    });

    it.each(['1.3.01', '11.3.0', '2.0.0'])('marks nothing for version %s', (version) => {
      renderChangelogPage(el, { markdown: RP_FIXTURE, build: { ...BUILD, version } });
      expect(el.querySelector('[aria-current]')).toBeNull();
      expect(el.textContent).toContain(`No notes for v${version} yet.`);
    });
  });

  it('defaults to the bundled CHANGELOG.md', () => {
    renderChangelogPage(el, { build: BUILD });
    expect(el.querySelector('#release-1\\.0\\.0')).not.toBeNull();
  });
});

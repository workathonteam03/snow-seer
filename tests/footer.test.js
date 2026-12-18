// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { mountFooter, updateFooterLinks } from '../src/ui/footer.js';
import { COMPANY, ATTRIBUTION_URLS, SAFETY_DISCLAIMER } from '../src/config.js';

// The removed service name is built from parts: tests/docs.test.js bans it as a literal outside the history.
const REMOVED_SERVICE = new RegExp('snow' + 'sure', 'i');
const BUILD = { version: '1.0.0', commit: 'abc1234', date: '2026-12-16' };
const HREFS = {
  legal: '#/legal?from=resorts',
  privacy: '#/privacy?from=resorts',
  changelog: '#/changelog?from=resorts',
};

function footer() {
  document.body.innerHTML =
    '<footer id="data-licence" class="site-footer"><p>&copy; OpenStreetMap contributors, ODbL, via OpenSkiMap</p></footer><div id="toasts"></div>';
  return document.getElementById('data-licence');
}

const mount = (el, over = {}) =>
  mountFooter(el, { company: COMPANY, build: BUILD, year: 2026, urls: ATTRIBUTION_URLS, ...over });

describe('mountFooter', () => {
  let el;
  beforeEach(() => {
    el = footer();
  });

  it('shows the company, contact, disclaimer, attributions, copyright and version', () => {
    mount(el);
    const text = el.textContent;
    for (const part of [
      'The Snowflow Orchestrators',
      'Sofia, Bulgaria',
      SAFETY_DISCLAIMER,
      '\u00A9 OpenStreetMap contributors, ODbL, via OpenSkiMap',
      'Weather data by Open-Meteo.com',
      'CC BY 4.0',
      '\u00A9 2026 The Snowflow Orchestrators',
      'v1.0.0 \u00B7 abc1234 \u00B7 2026-12-16',
      'Contact:',
    ]) {
      expect(text, part).toContain(part);
    }
    expect(text).not.toMatch(REMOVED_SERVICE);
    expect(el.dataset.mounted).toBe('true');
    expect(el.classList.contains('site-footer')).toBe(true);
  });

  it('links the contact address with mailto', () => {
    mount(el);
    const mail = el.querySelector('a[href^="mailto:"]');
    expect(mail.getAttribute('href')).toBe(`mailto:${COMPANY.email}`);
    expect(mail.textContent).toBe(COMPANY.email);
  });

  it('shows only the company name, with no placeholder, while the legal form is unknown', () => {
    mount(el);
    expect(el.querySelector('[data-placeholder]')).toBeNull();
    expect(el.textContent).not.toContain('to be completed');
    expect(el.textContent).not.toMatch(/\[[^\]]*\]/);
    expect(el.querySelector('p.font-semibold').textContent).toBe('The Snowflow Orchestrators');
  });

  it('shows a known legal form as text, without a placeholder', () => {
    mount(el, { company: { ...COMPANY, legalForm: 'EOOD', uic: '123456789' } });
    expect(el.querySelector('[data-placeholder]')).toBeNull();
    expect(el.textContent).toContain('The Snowflow Orchestrators EOOD');
  });

  it('every link has a self-describing text', () => {
    mount(el);
    const links = [...el.querySelectorAll('a')];
    expect(links.length).toBeGreaterThanOrEqual(8);
    for (const link of links) {
      const text = link.textContent.trim();
      expect(text).not.toBe('');
      expect(['here', 'link', 'click', 'click here']).not.toContain(text.toLowerCase());
    }
  });

  it('points external links to ATTRIBUTION_URLS, same tab, rel=noopener', () => {
    mount(el);
    const hrefs = [...el.querySelectorAll('a[href^="http"]')].map((a) => a.getAttribute('href'));
    expect(new Set(hrefs)).toEqual(new Set(Object.values(ATTRIBUTION_URLS)));
    for (const a of el.querySelectorAll('a[href^="http"]')) {
      expect(a.getAttribute('rel')).toBe('noopener');
      expect(a.hasAttribute('target')).toBe(false);
    }
    expect(el.querySelector('a[href="https://www.openstreetmap.org/copyright"]').textContent).toBe(
      'OpenStreetMap contributors',
    );
    expect(el.querySelector('a[href="https://openskimap.org"]').textContent).toBe('OpenSkiMap');
    expect(el.querySelector('a[href="https://creativecommons.org/licenses/by/4.0/"]').textContent).toBe('CC BY 4.0');
  });

  it('has the route links and the version link, and no <nav>', () => {
    mount(el);
    expect(el.querySelector('nav')).toBeNull();
    expect(el.querySelector('[data-footer-link="legal"]').textContent).toBe('Legal notice');
    expect(el.querySelector('[data-footer-link="privacy"]').textContent).toBe('Privacy');
    const version = el.querySelector('#footer-version');
    expect(version.dataset.footerLink).toBe('changelog');
    expect(version.textContent).toBe('v1.0.0 \u00B7 abc1234 \u00B7 2026-12-16');
    expect(version.getAttribute('aria-label')).toBe(
      "Version v1.0.0 \u00B7 abc1234 \u00B7 2026-12-16 \u2013 what's new",
    );
    for (const list of el.querySelectorAll('ul')) expect(list.getAttribute('aria-label')).toBeTruthy();
  });

  it('replaces the static fallback, and a second mount is a no-op', () => {
    mount(el);
    const html = el.innerHTML;
    const first = el.firstElementChild;
    mount(el, { year: 2030 });
    expect(el.innerHTML).toBe(html);
    expect(el.firstElementChild).toBe(first);
    expect(el.textContent.match(/OpenStreetMap contributors, ODbL/g)).toHaveLength(1);
  });
});

describe('updateFooterLinks', () => {
  it('sets the three route hrefs', () => {
    const el = footer();
    mount(el);
    updateFooterLinks(el, HREFS);
    expect(el.querySelector('[data-footer-link="legal"]').getAttribute('href')).toBe(HREFS.legal);
    expect(el.querySelector('[data-footer-link="privacy"]').getAttribute('href')).toBe(HREFS.privacy);
    expect(el.querySelector('#footer-version').getAttribute('href')).toBe(HREFS.changelog);
  });

  it('keeps the nodes, so a focused footer link stays focused', () => {
    const el = footer();
    mount(el);
    updateFooterLinks(el, HREFS);
    const legal = el.querySelector('[data-footer-link="legal"]');
    legal.focus();
    expect(document.activeElement).toBe(legal);
    updateFooterLinks(el, { legal: '#/legal', privacy: '#/privacy', changelog: '#/changelog' });
    expect(el.querySelector('[data-footer-link="legal"]')).toBe(legal);
    expect(document.activeElement).toBe(legal);
    expect(legal.getAttribute('href')).toBe('#/legal');
  });
});

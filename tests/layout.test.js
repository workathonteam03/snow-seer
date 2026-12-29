// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initSidebar, renderSidebar } from '../src/ui/sidebar.js';
import { addDaysISO, todayISO, heroTitle } from '../src/lib/dates.js';
import { classContrast, ruleBody } from './helpers/contrast.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const css = readFileSync(join(root, 'src', 'style.css'), 'utf8');

const KEPT = [
  'location-form',
  'location-input',
  'location-status',
  'search-button',
  'geolocate-button',
  'current-location',
  'date-input',
  'level-select',
  'compare-button',
  'alerts',
  'notices',
  'decision-card',
  'score-hint',
  'modal-root',
  'brand-mark',
  'hero',
  'hero-art',
  'hero-title',
  'day-today',
  'day-tomorrow',
  'resorts',
  'resorts-title',
  'resorts-lead',
  'resort-cards',
  'road-alerts',
  'week-timeline',
  'geolocate-hint',
  'toasts',
];
const NEW = [
  'home-link',
  'profile-avatar',
  'step-bar',
  'step-nav',
  'search-summary',
  'step-status',
  'main',
  'step-search',
  'step-resorts',
  'step-resort',
  'back-to-resorts',
  'resort-profile',
  'step-legal',
  'step-privacy',
  'step-changelog',
  'legal-title',
  'privacy-title',
  'changelog-title',
  'legal-back',
  'privacy-back',
  'changelog-back',
  'legal-content',
  'privacy-content',
  'changelog-content',
];
const PAGES = ['legal', 'privacy', 'changelog'];
const $ = (id) => document.getElementById(id);
const precedes = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

const LOADING = { location: false, resorts: false, weather: false, geocode: false };
const state = (over = {}) => ({
  date: todayISO(),
  level: 'intermediate',
  location: null,
  locationMatches: null,
  geocodeError: null,
  loading: LOADING,
  compareIds: [],
  ...over,
});

function loadPage() {
  document.documentElement.innerHTML = html
    .replace(/^<!doctype html>\s*/i, '')
    .replace(/^<html[^>]*>|<\/html>\s*$/g, '');
}

describe('layout shell', () => {
  beforeEach(loadPage);

  it('every kept and new id exists exactly once', () => {
    for (const id of [...KEPT, ...NEW]) expect(document.querySelectorAll(`#${id}`).length, id).toBe(1);
  });

  it('<main> holds exactly the three steps, then the three pages, in order; only the search step is visible at first', () => {
    const main = document.querySelector('main');
    expect(main.id).toBe('main');
    const children = [...main.children];
    const steps = ['search', 'resorts', 'resort', ...PAGES];
    expect(children.map((el) => el.dataset.step)).toEqual(steps);
    expect(children.map((el) => el.id)).toEqual(steps.map((step) => `step-${step}`));
    expect(children.map((el) => el.tagName)).toEqual(steps.map(() => 'SECTION'));
    expect(children.map((el) => el.hidden)).toEqual([false, true, true, true, true, true]);
    expect(document.querySelectorAll('[data-step]')).toHaveLength(6);
  });

  it('the location input sits in exactly one .field inside the white #search-card inside the hero (#33)', () => {
    const field = $('location-input').closest('.field');
    expect(field).not.toBeNull();
    expect($('search-card').contains(field)).toBe(true);
    expect($('hero').contains($('search-card'))).toBe(true);
    expect($('location-input').closest('#search-card')).toBe($('search-card'));
    expect(document.querySelectorAll('#search-card .field input#location-input')).toHaveLength(1);
    expect(document.querySelectorAll('.location-pill')).toHaveLength(0);
    expect($('location-form').parentElement).toBe($('search-card'));
  });

  it('#location-status takes no space when empty but stays a polite live region (#33)', () => {
    const status = $('location-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect($('location-input').getAttribute('aria-describedby')).toBe('location-status');
    expect(
      [...status.classList].filter((c) => /^(min-h-|h-|p[xytblr]?-|border|hidden$|empty:hidden$)/.test(c)),
    ).toEqual([]);
    expect(status.children).toHaveLength(0);
    expect(status.textContent).toBe('');
  });

  it.each(PAGES)('the %s page: labelled by its one focusable h2, a Back link and a content container', (page) => {
    const section = $(`step-${page}`);
    expect(section.getAttribute('aria-labelledby')).toBe(`${page}-title`);
    const headings = section.querySelectorAll('h2');
    expect(headings).toHaveLength(1);
    expect(headings[0].id).toBe(`${page}-title`);
    expect(headings[0].getAttribute('tabindex')).toBe('-1');
    const back = $(`${page}-back`);
    expect(back.tagName).toBe('A');
    expect(back.getAttribute('href')).toBe('#/');
    expect(back.textContent.trim()).toBe('Back');
    expect(back.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    for (const id of [`${page}-back`, `${page}-content`]) expect(section.contains($(id)), id).toBe(true);
  });

  it('the pages carry their titles and no draft or placeholder note', () => {
    expect($('legal-title').textContent.trim()).toBe('Legal notice');
    expect($('privacy-title').textContent.trim()).toBe('Privacy');
    expect($('changelog-title').textContent.trim()).toBe("What's new");
    for (const page of ['legal', 'privacy', 'changelog']) {
      const section = $(`step-${page}`);
      expect(section.querySelector('.draft-note'), page).toBeNull();
      expect(section.textContent, page).not.toContain('to be completed');
    }
  });

  it('#notices and #step-status sit outside and before <main>', () => {
    const main = document.querySelector('main');
    for (const id of ['notices', 'step-status']) {
      expect(main.contains($(id)), id).toBe(false);
      expect(precedes($(id), main), id).toBe(true);
    }
    expect($('notices').getAttribute('aria-label')).toBe('Notices');
  });

  it('#step-status is a polite, visually hidden live region', () => {
    const status = $('step-status');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.classList.contains('sr-only')).toBe(true);
  });

  it('the step bar holds the only <nav>: an ordered Search / Resorts / Resort list, plus the search summary', () => {
    const bar = $('step-bar');
    expect(bar.hidden).toBe(true);
    expect(document.querySelectorAll('nav')).toHaveLength(1);
    const nav = $('step-nav');
    expect(nav.tagName).toBe('NAV');
    expect(nav.getAttribute('aria-label')).toBe('Steps');
    expect(bar.contains(nav)).toBe(true);
    const items = [...nav.querySelectorAll('ol > li')];
    expect(items.map((li) => li.textContent.trim())).toEqual(['Search', 'Resorts', 'Resort']);
    expect(items[0].querySelector('a')).not.toBeNull();
    expect(items[1].querySelector('a')).not.toBeNull();
    // The Resort step is not reached yet: a plain span, not a link.
    expect(items[2].firstElementChild.tagName).toBe('SPAN');
    expect(items[2].querySelector('a')).toBeNull();
    expect(bar.contains($('search-summary'))).toBe(true);
    for (const word of ['Explore', 'Saved', 'Profile']) expect(document.body.textContent).not.toContain(word);
  });

  it('each step is labelled by its heading; the step headings take focus programmatically', () => {
    expect($('step-search').getAttribute('aria-labelledby')).toBe('hero-title');
    expect($('step-resorts').getAttribute('aria-labelledby')).toBe('resorts-title');
    expect($('step-resort').getAttribute('aria-labelledby')).toBe('decision-title');
    expect($('hero-title').getAttribute('tabindex')).toBe('-1');
    expect($('resorts-title').getAttribute('tabindex')).toBe('-1');
    expect($('resorts-title').textContent.trim()).toBe('Resorts');
  });

  it('the search step holds the site hero; the resorts step holds the alerts, the list and the compare button', () => {
    expect($('step-search').contains($('hero'))).toBe(true);
    expect($('hero').classList.contains('site-hero')).toBe(true);
    for (const id of ['alerts', 'resorts', 'compare-button']) expect($('step-resorts').contains($(id)), id).toBe(true);
  });

  it('the hero is two columns from lg (copy left, card right) and one column below', () => {
    const grid = $('hero-copy').parentElement;
    expect($('hero').contains(grid)).toBe(true);
    expect(grid.contains($('search-card'))).toBe(true);
    for (const name of [
      'mx-auto',
      'grid',
      'w-full',
      'max-w-7xl',
      'grid-cols-1',
      'lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]',
    ]) {
      expect(grid.classList.contains(name), name).toBe(true);
    }
    expect(precedes($('hero-copy'), $('search-card'))).toBe(true);
    for (const name of ['card', 'search-card']) expect($('search-card').classList.contains(name), name).toBe(true);
    expect($('hero-copy').contains($('hero-title'))).toBe(true);
    expect($('hero-title').classList.contains('hero-title')).toBe(true);
    expect($('hero-copy').querySelector('p.hero-lead').textContent).toBe(
      'Get clear, simple recommendations based on real conditions.',
    );
  });

  it('the hero art and the snowfall are decorative and sit behind the content', () => {
    const grid = $('hero-copy').parentElement;
    const snowfall = document.querySelector('#hero .snowfall');
    expect(snowfall).not.toBeNull();
    for (const el of [$('hero-art'), snowfall]) {
      expect(el.getAttribute('aria-hidden')).toBe('true');
      expect(el.classList.contains('-z-10')).toBe(true);
      expect(precedes(el, grid)).toBe(true);
    }
    expect($('hero').className).not.toContain('on-dark');
  });

  it('the resort step: back link, main column road alerts > decision > outlook, profile and the score hint in an aside', () => {
    const step = $('step-resort');
    const back = $('back-to-resorts');
    expect(back.tagName).toBe('A');
    expect(back.getAttribute('href')).toBe('#/resorts');
    expect(back.textContent.trim()).toBe('All resorts');
    expect(back.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    expect(step.contains(back)).toBe(true);
    const column = $('decision-card').parentElement;
    expect([...column.children].map((el) => el.id)).toEqual(['road-alerts', 'decision-card', 'week-timeline']);
    expect(step.contains(column)).toBe(true);
    const aside = $('resort-profile').closest('aside');
    expect(aside).not.toBeNull();
    expect(aside.getAttribute('aria-label')).toBe('About this resort');
    expect(step.contains(aside)).toBe(true);
    expect(aside.contains($('score-hint'))).toBe(true);
    expect(
      $('resort-profile').compareDocumentPosition($('score-hint')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect($('score-hint').tagName).toBe('SECTION');
    expect($('score-hint').getAttribute('aria-labelledby')).toBe('score-hint-title');
    expect($('score-hint').hidden).toBe(true);
    expect($('resort-profile').tagName).toBe('SECTION');
    expect($('resort-profile').getAttribute('aria-labelledby')).toBe('profile-title');
    expect($('road-alerts').hidden).toBe(true);
    expect($('week-timeline').hidden).toBe(true);
    expect($('week-timeline').getAttribute('aria-label')).toBe('7-day outlook');
  });

  it('header shows brand and tagline; the brand is a home link', () => {
    const header = document.querySelector('header');
    expect(header.querySelector('h1').textContent.trim()).toBe('Snow Seer');
    expect(header.textContent).toContain('Less forecasting. More skiing.');
    expect(header.querySelector('#brand-mark')).not.toBeNull();
    const avatar = header.querySelector('#profile-avatar');
    expect(avatar).not.toBeNull();
    expect(avatar.parentElement.lastElementChild).toBe(avatar);
    expect(document.getElementById('resort-source')).toBeNull();
    const home = $('home-link');
    expect(home.tagName).toBe('A');
    expect(home.getAttribute('href')).toBe('#/');
    expect(header.contains(home)).toBe(true);
    expect(home.contains($('brand-mark'))).toBe(true);
  });

  it('hero holds the controls with the right labels', () => {
    const hero = document.getElementById('hero');
    expect(hero.className).not.toContain('on-dark');
    expect(hero.classList.contains('site-hero')).toBe(true);
    expect(hero.getAttribute('aria-labelledby')).toBe('hero-title');
    for (const id of [
      'location-form',
      'geolocate-button',
      'day-today',
      'day-tomorrow',
      'date-input',
      'level-select',
      'search-button',
    ]) {
      expect(hero.querySelector(`#${id}`), id).not.toBeNull();
    }
    expect(document.getElementById('search-button').textContent).toContain('Check conditions');
    expect(document.getElementById('search-button').getAttribute('type')).toBe('submit');
    expect(document.getElementById('geolocate-button').textContent).toContain('Use my location');
    expect(document.querySelector('label[for="date-input"]').textContent).toContain('Other date');
    const group = document.querySelector('[role="group"][aria-label="Day"]');
    expect(group.querySelector('#day-today').getAttribute('aria-pressed')).not.toBeNull();
    expect(group.querySelector('#day-tomorrow').getAttribute('aria-pressed')).not.toBeNull();
    expect(document.getElementById('day-today').getAttribute('type')).toBe('button');
  });

  it('the Other date and Skier level fields stack below sm and sit side by side from sm (issue #54)', () => {
    const wrapper = $('date-input').closest('.grid');
    expect(wrapper.contains($('level-select'))).toBe(true);
    expect([...wrapper.classList]).toEqual(expect.arrayContaining(['grid', 'grid-cols-1', 'sm:grid-cols-2']));
    expect(wrapper.classList.contains('grid-cols-2')).toBe(false);
    for (const id of ['date-input', 'level-select']) {
      expect($(id).classList.contains('w-full'), id).toBe(true);
    }
    expect(precedes($('date-input'), $('level-select'))).toBe(true);
    expect(document.querySelector('label[for="level-select"]').textContent.trim()).toBe('Skier level');
  });

  it('list section: one ranked list at every width under a column header, ghost compare button in the heading row', () => {
    const list = $('resorts');
    expect(list.tagName).toBe('SECTION');
    expect(list.classList.contains('resort-list-block')).toBe(true);
    expect($('resorts-title').getAttribute('tabindex')).toBe('-1');
    expect($('resorts-title').classList.contains('wrap-anywhere')).toBe(true);
    expect($('resorts-lead').textContent.trim()).toBe('Tick two to compare.');
    const cards = $('resort-cards');
    expect(cards.tagName).toBe('OL');
    expect(cards.classList.contains('resort-list')).toBe(true);
    expect(cards.getAttribute('aria-label')).toBe('Ranked resorts');
    expect([...cards.classList].some((name) => name.endsWith(':hidden') || name === 'hidden')).toBe(false);
    expect(document.getElementById('table-container')).toBeNull();
    expect(html).not.toContain('<table');
    const head = list.querySelector('.resort-head-row');
    expect(head.getAttribute('aria-hidden')).toBe('true');
    expect(head.nextElementSibling).toBe(cards);
    expect([...head.children].map((span) => span.textContent)).toEqual([
      '#',
      'Resort',
      'Verdict',
      'Score',
      'Fresh snow',
      'Wind',
      'Lifts · runs',
      'Compare',
    ]);
    const compare = list.querySelector('#compare-button');
    expect(compare.classList.contains('btn')).toBe(true);
    expect(compare.classList.contains('btn--ghost')).toBe(true);
    expect(compare.classList.contains('btn--dark')).toBe(false);
    expect(compare.querySelector('svg.icon')).not.toBeNull();
    expect(compare.querySelector('[data-compare-label]').textContent).toBe('Compare (0/2)');
    expect(list.textContent).not.toContain('Tick two resorts to compare them.');
  });

  it('the alerts section is a grid of banners that stays hidden until there are alerts', () => {
    const alerts = $('alerts');
    expect(alerts.hidden).toBe(true);
    expect(alerts.getAttribute('aria-label')).toBe('Severe weather alerts');
    expect(alerts.classList.contains('grid')).toBe(true);
    expect(alerts.classList.contains('gap-3')).toBe(true);
  });

  it('drops the old sidebar grid; the resort step grid is one column, then the main column and a 400 px aside from 1100 px', () => {
    expect(html).not.toContain('lg:grid-cols-[26rem_1fr]');
    expect(html).not.toContain('lg:sticky');
    const grid = $('decision-card').parentElement.parentElement;
    expect($('step-resort').contains(grid)).toBe(true);
    expect(grid.classList.contains('grid')).toBe(true);
    expect(grid.classList.contains('grid-cols-1')).toBe(true);
    expect(grid.classList.contains('min-[1100px]:grid-cols-[minmax(0,1fr)_400px]')).toBe(true);
    expect(grid.classList.contains('gap-6')).toBe(true);
    expect([...grid.classList].some((name) => name.startsWith('lg:grid-cols'))).toBe(false);
    expect(html).not.toContain('_22rem]');
    // The page is a 24 px stack: the back button, then the grid.
    expect($('step-resort').classList.contains('space-y-6')).toBe(true);
    expect($('step-resort').classList.contains('space-y-4')).toBe(false);
    expect($('back-to-resorts').nextElementSibling).toBe(grid);
  });

  it('the step bar row wraps, spreads the steps and the search summary and keeps a 16 px gap (resort-nav)', () => {
    const row = $('step-nav').parentElement;
    expect(row.parentElement).toBe($('step-bar'));
    expect([...row.classList]).toEqual(
      expect.arrayContaining(['flex', 'flex-wrap', 'items-center', 'justify-between', 'gap-4']),
    );
    expect(row.contains($('search-summary'))).toBe(true);
    expect([...$('search-summary').classList]).toEqual(
      expect.arrayContaining(['min-w-0', 'flex', 'flex-wrap', 'items-center', 'gap-x-4']),
    );
  });

  it('every search control sits in the white #search-card, styled by the shared pieces', () => {
    for (const id of [
      'location-input',
      'geolocate-button',
      'day-today',
      'day-tomorrow',
      'date-input',
      'level-select',
      'search-button',
    ]) {
      expect($('search-card').contains($(id)), id).toBe(true);
    }
    for (const name of ['btn', 'btn--primary', 'btn--lg'])
      expect($('search-button').classList.contains(name), name).toBe(true);
    for (const name of ['btn', 'btn--ghost']) expect($('geolocate-button').classList.contains(name), name).toBe(true);
    expect($('day-today').closest('[role="group"]').classList.contains('segmented')).toBe(true);
    for (const id of ['date-input', 'level-select']) expect($(id).closest('.field'), id).not.toBeNull();
    expect($('level-select').closest('.field').classList.contains('field--select')).toBe(true);
    for (const forAttr of ['date-input', 'level-select']) {
      expect(document.querySelector(`label[for="${forAttr}"]`).classList.contains('label'), forAttr).toBe(true);
    }
    expect(document.querySelector('label[for="location-input"]').classList.contains('sr-only')).toBe(true);
  });

  it('#current-location is a .chip that wraps long place names and reaches 4.5:1', () => {
    const chip = $('current-location');
    for (const name of ['chip', 'whitespace-normal', 'wrap-anywhere', 'max-w-full']) {
      expect(chip.classList.contains(name), name).toBe(true);
    }
    expect(classContrast(css, '.chip')).toBeGreaterThanOrEqual(4.5);
  });

  it('#toasts is a fixed region directly in <body>, outside <main>', () => {
    const toasts = document.getElementById('toasts');
    expect(toasts.parentElement).toBe(document.body);
    expect(document.querySelector('main').contains(toasts)).toBe(false);
    expect(toasts.classList.contains('fixed')).toBe(true);
    expect(toasts.getAttribute('aria-label')).toBe('Messages');
    expect(toasts.getAttribute('role')).toBe('region');
    expect(toasts.nextElementSibling.id).toBe('modal-root');
    expect(toasts.previousElementSibling.tagName).toBe('FOOTER');
  });

  it('#geolocate-hint directly follows the geolocate button, is a status line and reaches 4.5:1', () => {
    const hint = document.getElementById('geolocate-hint');
    expect(document.getElementById('geolocate-button').nextElementSibling).toBe(hint);
    expect(hint.getAttribute('role')).toBe('status');
    expect(hint.classList.contains('hint')).toBe(true);
    expect(hint.classList.contains('empty:hidden')).toBe(true);
    expect(classContrast(css, '.hint')).toBeGreaterThanOrEqual(4.5);
  });

  it('the reduced-motion block turns the notice pulse and the snowfall off', () => {
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toMatch(/\.notice-pulse\s*\{\s*animation:\s*none;/);
    expect(block).toMatch(/\.snowfall\s*\{\s*animation:\s*none;/);
    expect(css).toMatch(/@keyframes snowseer-notice-pulse/);
    expect(css).toMatch(/@keyframes snowfall/);
  });

  it('has no unpaired focus:outline-none', () => {
    for (const el of document.querySelectorAll('[class*="focus:outline-none"]')) {
      expect(el.className).toMatch(/focus-visible:ring/);
    }
  });

  it('shows the OpenSkiMap / ODbL licence line once, in a footer outside the header', () => {
    const footers = document.querySelectorAll('footer');
    expect(footers).toHaveLength(1);
    expect(footers[0].textContent).toContain('© OpenStreetMap contributors, ODbL, via OpenSkiMap');
    expect(document.querySelector('header').contains(footers[0])).toBe(false);
  });

  it('the footer is the #data-licence .site-footer band outside <main>, directly before #toasts', () => {
    const footer = document.querySelector('footer');
    expect(footer.id).toBe('data-licence');
    expect(footer.classList.contains('site-footer')).toBe(true);
    expect(footer.className).not.toMatch(/on-dark|navy/);
    expect(document.querySelector('main').contains(footer)).toBe(false);
    expect(footer.nextElementSibling.id).toBe('toasts');
  });

  it('the header is the .site-header sky band', () => {
    expect(document.querySelector('header').classList.contains('site-header')).toBe(true);
  });

  it('sticky footer: <body> is a viewport-high flex column, <main> grows, the footer stays in the flow', () => {
    const body = document.body.classList;
    for (const name of ['flex', 'flex-col', 'min-h-screen']) expect(body.contains(name), name).toBe(true);
    expect($('main').classList.contains('flex-1')).toBe(true);
    const footer = $('data-licence').classList;
    expect(footer.contains('shrink-0')).toBe(true);
    for (const name of ['fixed', 'sticky', 'absolute']) expect(footer.contains(name), name).toBe(false);
  });

  it('sticky footer: a centred, max-width direct child of <body> keeps the full width (w-full)', () => {
    const centred = [...document.body.children].filter((el) => el.classList.contains('mx-auto'));
    expect(centred.map((el) => el.id)).toContain('notices');
    for (const el of centred) expect(el.classList.contains('w-full'), el.id).toBe(true);
  });

  it('the hero legend is a static, non-interactive GO / MAYBE / NO-GO row (T-LAY-7)', () => {
    const list = $('hero-verdicts');
    expect(list.tagName).toBe('UL');
    expect(list.getAttribute('aria-label')).toBeTruthy();
    expect($('hero-copy').contains(list)).toBe(true);
    const items = [...list.querySelectorAll(':scope > li')];
    expect(items).toHaveLength(3);
    expect(items.map((li) => li.textContent.trim())).toEqual(['GO', 'MAYBE', 'NO-GO']);
    expect(items.map((li) => li.firstElementChild.className)).toEqual([
      'status status--go',
      'status status--maybe',
      'status status--nogo',
    ]);
    for (const li of items) {
      expect(li.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(1);
      expect(li.querySelector('svg').getAttribute('focusable')).toBe('false');
    }
    expect(list.querySelector('a, button, input, [tabindex], [title], [role="button"]')).toBeNull();
  });

  it('the header holds the brand and the avatar only: no "Resorts:" chip (T-LAY-8)', () => {
    const header = document.querySelector('header');
    expect(header.textContent).not.toContain('Resorts:');
    expect(header.querySelector('.chip')).toBeNull();
    expect(header.textContent).not.toContain('OpenSkiMap');
  });

  it('the step bar is a .stepbar whose current step is the accent fill (T-LAY-10)', () => {
    expect($('step-nav').classList.contains('stepbar')).toBe(true);
    const rule = ruleBody(css, '.stepbar [aria-current="step"]');
    expect(rule).toContain('background: var(--color-accent)');
    expect(rule).toContain('color: var(--color-on-accent)');
  });

  it('a pressed golden day keeps its gold edge (the pressed rule is more specific) and a row title underlines on row hover', () => {
    expect(ruleBody(css, '.week-day--golden[aria-pressed="true"]')).toContain('border-color: var(--color-gold-line)');
    expect(css).toMatch(/\.resort-row:hover \.resort-row__title\s*\{\s*text-decoration:\s*underline/);
  });

  it('the column header and the rows share one grid from 1200 px, and the header hides without rows', () => {
    const wide = css.slice(css.indexOf('@media (min-width: 1200px)'));
    expect(wide).toMatch(
      /\.resort-row,\s*\.resort-head-row\s*\{[^}]*grid-template-columns:\s*40px minmax\(0, 1fr\) 120px 56px 96px 96px 168px 136px/,
    );
    expect(ruleBody(css, '.resort-head-row')).toContain('display: none');
    expect(css).toContain('.resort-list-block:not(:has(.resort-row)) .resort-head-row');
  });

  it('nothing can force a horizontal scroll: wrapping text, minmax(0, …) columns, scrolling tracks (T-LAY-11)', () => {
    expect($('current-location').className).toMatch(/wrap-anywhere/);
    expect($('hero-copy').parentElement.className).toContain('minmax(0,');
    for (const name of ['min-w-0']) expect($('hero-copy').classList.contains(name), name).toBe(true);
    expect($('search-card').className).not.toMatch(/(^|\s)(w-\d|w-\[|min-w-\[|max-w-\[)/);
    expect($('resorts-title').classList.contains('wrap-anywhere')).toBe(true);
    expect(ruleBody(css, '.resort-row__title')).toContain('overflow-wrap: anywhere');
  });

  it('every button and link outside the step bar is a 44 px target (T-LAY-12)', () => {
    for (const selector of [
      '.btn',
      '.btn-icon',
      '.check',
      '.segmented button',
      '.stepbar a',
      '.place-option',
      '.icon-link',
      '.resort-row__title',
      '.week-day',
      '.site-footer li .link',
      '.best-week .link',
    ]) {
      expect(ruleBody(css, selector), selector).toContain('min-height: var(--tap)');
    }
    expect(ruleBody(css, ':root')).toContain('--tap: 44px');
    const shared = ['btn', 'btn-icon', 'check', 'icon-link', 'place-option', 'min-h-11'];
    // Exemptions: the step bar (#step-nav), the .segmented buttons and the .best-week link; the rules above set
    // min-height: var(--tap) for each.
    const loose = [...document.querySelectorAll('button, a')]
      .filter((el) => !el.closest('#step-nav') && !el.closest('.segmented') && !el.closest('.best-week'))
      .filter((el) => !shared.some((name) => el.classList.contains(name)));
    expect(loose.map((el) => el.id || el.outerHTML.slice(0, 60))).toEqual([]);
  });

  it("the What's new prose has a heading hierarchy: release h3s with dividers, caps h4s, a marked current release", () => {
    const h3 = ruleBody(css, '.prose-lite h3');
    expect(h3).toContain('font-size: var(--fs-lg)');
    expect(h3).toContain('color: var(--color-ink)');
    expect(ruleBody(css, '.prose-lite h3:not(:first-of-type)')).toMatch(
      /border-top: 1px solid var\(--color-line\).*padding-top: 24px/,
    );
    const h4 = ruleBody(css, '.prose-lite h4');
    expect(h4).toContain('font-size: var(--fs-xs)');
    expect(h4).toContain('text-transform: uppercase');
    expect(ruleBody(css, '.prose-lite h3[aria-current]')).toMatch(
      /border-left: 4px solid var\(--color-accent-ink\).*padding-left: 12px/,
    );
    expect(ruleBody(css, '.prose-lite li::marker')).toContain('color: var(--color-ink-muted)');
    expect(ruleBody(css, '.prose-lite code')).toContain('border-radius: var(--r-sm)');
    expect(ruleBody(css, '.prose-lite blockquote')).toContain('border-left: 4px solid var(--color-line-strong)');
    for (const selector of ['.prose-lite h3', '.prose-lite h4', '.prose-lite blockquote']) {
      expect(classContrast(css, selector), selector).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the week strip scroller clips its sr-only labels and its trend lines up with the day columns (T-LAY-13)', () => {
    // An absolutely positioned .sr-only label inside a day cell escapes a scroller that is not its containing
    // block and widens the whole page (real-browser finding at 390 px), so the scroller must be positioned.
    expect(ruleBody(css, '.week__scroll')).toContain('position: relative');
    // The columns are separated by an 8 px gap, so the svg is one gap wider than the track, half a gap each side:
    // every 100-unit slice of its viewBox then runs from the middle of one gap to the middle of the next.
    const trend = ruleBody(css, '.week__trend');
    expect(trend).toContain('width: calc(100% + 8px)');
    expect(trend).toContain('margin-inline: -4px');
  });

  it('the UNKNOWN pill (about 111 px with its icon) fits a 104 px week column: its icon is hidden there, the word stays (T-LAY-14)', () => {
    expect(ruleBody(css, '.week')).toContain('--week-col: 104px');
    expect(ruleBody(css, '.week-day .status--unknown svg')).toContain('display: none');
    // The columns are 104 px so that 7 of them and 6 gaps (776 px) fit the card at 1366 px without scrolling.
    expect(7 * 104 + 6 * 8).toBe(776);
  });

  it('the compare dialog card is lifted with the shadow-2 elevation', () => {
    expect(ruleBody(css, '.dialog-scrim .card')).toContain('box-shadow: var(--shadow-2)');
  });

  it('no external resources', () => {
    expect(html).not.toMatch(/https?:\/\//);
    expect(css).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/<link[^>]+stylesheet/);
  });
});

describe('controls', () => {
  let handlers;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 10, 0));
    loadPage();
    handlers = {
      onInput: vi.fn(),
      onCommit: vi.fn(),
      onGeolocate: vi.fn(),
      onDate: vi.fn(),
      onLevel: vi.fn(),
      onCompare: vi.fn(),
    };
    initSidebar(handlers);
  });
  afterEach(() => vi.useRealTimers());

  it('mounts the hero art and the brand mark', () => {
    expect(document.querySelector('#hero-art svg')).not.toBeNull();
    expect(document.querySelector('#brand-mark svg')).not.toBeNull();
    expect(document.querySelector('#profile-avatar svg')).not.toBeNull();
  });

  it('a located label already carrying its coordinates is not repeated', () => {
    for (const label of ['Sofia (42.6701, 23.3713)', 'My location (42.6701, 23.3713)']) {
      renderSidebar(null, state({ location: { label, lat: 42.6701, lon: 23.3713 } }), {});
      expect(document.getElementById('current-location').textContent).toBe(`Showing resorts near ${label}`);
    }
  });

  it('profile avatar is a labelled, non-interactive placeholder', () => {
    const avatar = document.getElementById('profile-avatar');
    expect(avatar.getAttribute('role')).toBe('img');
    expect(avatar.getAttribute('aria-label')).toBe('Profile (coming soon)');
    expect(['A', 'BUTTON']).not.toContain(avatar.tagName);
    for (const attr of ['tabindex', 'href', 'onclick', 'title']) expect(avatar.hasAttribute(attr)).toBe(false);
    const classes = [...avatar.classList];
    expect(classes).toContain('rounded-full');
    expect(classes.some((c) => c.startsWith('ring-'))).toBe(true);
    expect(classes.some((c) => c.startsWith('cursor-') || c.startsWith('hover:'))).toBe(false);
    const home = document.getElementById('home-link');
    for (const el of document.querySelector('header').querySelectorAll('a, button'))
      expect(home.contains(el)).toBe(true);
  });

  it('clicking the day buttons calls onDate inside the date window', () => {
    document.getElementById('day-tomorrow').click();
    expect(handlers.onDate).toHaveBeenLastCalledWith('2027-01-01');
    expect(handlers.onDate).toHaveBeenLastCalledWith(addDaysISO(todayISO(), 1));
    document.getElementById('day-today').click();
    expect(handlers.onDate).toHaveBeenLastCalledWith('2026-12-31');
    renderSidebar(null, state(), {});
    const input = document.getElementById('date-input');
    expect(input.min <= '2027-01-01' && '2027-01-01' <= input.max).toBe(true);
  });

  it('aria-pressed follows state.date; an other date un-presses both', () => {
    const today = document.getElementById('day-today');
    const tomorrow = document.getElementById('day-tomorrow');
    renderSidebar(null, state({ date: '2026-12-31' }), {});
    expect([today.getAttribute('aria-pressed'), tomorrow.getAttribute('aria-pressed')]).toEqual(['true', 'false']);
    renderSidebar(null, state({ date: '2027-01-01' }), {});
    expect([today.getAttribute('aria-pressed'), tomorrow.getAttribute('aria-pressed')]).toEqual(['false', 'true']);
    renderSidebar(null, state({ date: '2027-01-03' }), {});
    expect([today.getAttribute('aria-pressed'), tomorrow.getAttribute('aria-pressed')]).toEqual(['false', 'false']);
    expect(document.getElementById('date-input').value).toBe('2027-01-03');
  });

  describe('Other date outside the forecast window', () => {
    // Clock is 2026-12-31, so the window is 2026-12-31 … 2027-01-06.
    const dateInput = () => document.getElementById('date-input');
    const show = (date) => renderSidebar(null, state({ date }), {});
    const change = (value) => {
      dateInput().value = value;
      dateInput().dispatchEvent(new Event('change'));
    };
    beforeEach(() => show('2027-01-02'));

    it('an out-of-window date typed into Other date reverts to the selected date when the field is left (issue #16)', () => {
      dateInput().focus();
      change('2027-01-15');
      expect(dateInput().value).toBe('2027-01-15');
      dateInput().blur();
      expect(dateInput().value).toBe('2027-01-02');
      expect(handlers.onDate).not.toHaveBeenCalled();
    });

    it('a cleared Other date reverts to the selected date when the field is left', () => {
      dateInput().focus();
      change('');
      dateInput().blur();
      expect(dateInput().value).toBe('2027-01-02');
      expect(handlers.onDate).not.toHaveBeenCalled();
    });

    it('a date before today or one day past the window reverts (boundaries)', () => {
      for (const value of ['2026-12-30', '2027-01-07']) {
        change(value);
        expect(dateInput().value).toBe('2027-01-02');
      }
      expect(handlers.onDate).not.toHaveBeenCalled();
    });

    it('an out-of-window change without focus (picker / clear button) reverts at once', () => {
      change('2027-01-15');
      expect(dateInput().value).toBe('2027-01-02');
      expect(handlers.onDate).not.toHaveBeenCalled();
    });

    it('an in-window Other date still commits and is not reverted on leave', () => {
      dateInput().focus();
      change('2027-01-06');
      expect(handlers.onDate).toHaveBeenCalledWith('2027-01-06');
      show('2027-01-06');
      dateInput().blur();
      expect(dateInput().value).toBe('2027-01-06');
      expect(handlers.onDate).toHaveBeenCalledTimes(1);
    });

    it('the revert follows the latest rendered date', () => {
      show('2027-01-04');
      dateInput().focus();
      change('2027-01-15');
      dateInput().blur();
      expect(dateInput().value).toBe('2027-01-04');
    });
  });

  it('hero title follows date', () => {
    for (const date of ['2026-12-31', '2027-01-01', '2027-01-04']) {
      renderSidebar(null, state({ date }), {});
      expect(document.getElementById('hero-title').textContent).toBe(heroTitle(date, '2026-12-31'));
    }
    expect(document.getElementById('hero-title').textContent).toBe('Is Mon 4 Jan a ski day?');
  });

  it('keeps the existing sidebar behaviour', () => {
    const onPreviewCommit = vi.fn();
    renderSidebar(
      null,
      state({
        compareIds: ['a', 'b'],
        location: { label: 'Innsbruck', lat: 47.2692, lon: 11.4041 },
        locationMatches: { query: 'Munich', places: [{ label: 'Munich', lat: 48, lon: 11 }] },
      }),
      { onPreviewCommit },
    );
    expect(document.getElementById('compare-button').textContent).toContain('Compare (2/2)');
    expect(document.getElementById('compare-button').disabled).toBe(false);
    // The count goes into its own span, so the compare icon survives every render.
    expect(document.querySelector('#compare-button svg')).not.toBeNull();
    expect(document.querySelector('#compare-button [data-compare-label]').textContent).toBe('Compare (2/2)');
    expect(document.getElementById('current-location').textContent).toBe(
      'Showing resorts near Innsbruck (47.2692, 11.4041)',
    );
    const preview = document.querySelector('#location-status button');
    expect(preview.textContent).toBe('Munich');
    expect(preview.classList.contains('place-option')).toBe(true);
    expect(preview.classList.contains('on-light')).toBe(false);
    expect(preview.querySelector('svg')).not.toBeNull();
    expect(preview.title).toBe('Load resorts near this place');
    preview.click();
    expect(onPreviewCommit).toHaveBeenCalledWith({ label: 'Munich', lat: 48, lon: 11 });
    expect(document.getElementById('geolocate-button').querySelector('.spinner')).toBeNull();
    const options = [...document.getElementById('level-select').options];
    expect(options.map((o) => [o.value, o.textContent])).toEqual([
      ['beginner', 'Beginner'],
      ['intermediate', 'Intermediate'],
      ['expert', 'Expert'],
      ['powder', 'Powder Chaser'],
    ]);
  });

  const VAILS = [
    { label: 'Vail, Colorado, United States', lat: 39.6, lon: -106.4 },
    { label: 'Vail, Arizona, United States', lat: 32, lon: -110.7 },
    { label: 'Vail, Iowa, United States', lat: 42, lon: -95.2 },
  ];
  const listButtons = () => [
    ...document.querySelectorAll('#location-status ul[aria-label="Matching places"] > li > button'),
  ];

  it('lists every match as a button', () => {
    renderSidebar(null, state({ locationMatches: { query: 'Vail', places: VAILS } }), {});
    expect(document.querySelector('#location-status p').textContent).toBe('3 places match "Vail". Pick one:');
    const buttons = listButtons();
    expect(buttons.map((b) => b.textContent)).toEqual(VAILS.map((p) => p.label));
    for (const button of buttons) {
      expect(button.type).toBe('button');
      expect(button.classList.contains('place-option')).toBe(true);
      expect(button.classList.contains('max-w-full')).toBe(true);
      expect(button.querySelector('svg')).not.toBeNull();
      expect(button.title).toBe('Load resorts near this place');
    }
  });

  it('clicking the second match commits the second place', () => {
    const onPreviewCommit = vi.fn();
    renderSidebar(null, state({ locationMatches: { query: 'Vail', places: VAILS } }), { onPreviewCommit });
    listButtons()[1].click();
    expect(onPreviewCommit).toHaveBeenCalledExactlyOnceWith(VAILS[1]);
  });

  it('a long match label and query wrap instead of overflowing', () => {
    const query = 'x'.repeat(45);
    renderSidebar(null, state({ locationMatches: { query, places: VAILS } }), {});
    expect([...document.querySelector('#location-status p').classList]).toEqual(
      expect.arrayContaining(['wrap-anywhere', 'max-w-full']),
    );
    expect(listButtons()[0].classList.contains('wrap-anywhere')).toBe(true);
  });

  it('the geocode error wraps a long unbroken query instead of overflowing', () => {
    const geocodeError = `No place found for "${'x'.repeat(45)}".`;
    renderSidebar(null, state({ geocodeError }), {});
    const message = document.querySelector('#location-status [role="status"]');
    expect(message.textContent).toBe(geocodeError);
    expect([...message.classList]).toEqual(expect.arrayContaining(['wrap-anywhere', 'max-w-full']));
  });

  it('with no location and not locating, #current-location is empty (no endless "Locating…")', () => {
    renderSidebar(null, state(), {});
    expect(document.getElementById('current-location').textContent).toBe('');
  });

  it('while locating: "Locating…", a spinner, aria-busy and a disabled button; none of it afterwards', () => {
    const button = document.getElementById('geolocate-button');
    renderSidebar(null, state({ loading: { ...LOADING, location: true } }), {});
    expect(document.getElementById('current-location').textContent).toBe('Locating…');
    const spinner = button.querySelector('.spinner');
    expect(spinner).not.toBeNull();
    expect(spinner.getAttribute('aria-hidden')).toBe('true');
    expect(
      button.querySelector('svg').hasAttribute('hidden') || button.querySelector('svg').classList.contains('hidden'),
    ).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.disabled).toBe(true);
    // A second render while still loading keeps one spinner.
    renderSidebar(null, state({ loading: { ...LOADING, location: true } }), {});
    expect(button.querySelectorAll('.spinner')).toHaveLength(1);
    renderSidebar(null, state(), {});
    expect(button.querySelector('.spinner')).toBeNull();
    expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(
      button.querySelector('svg').hasAttribute('hidden') || button.querySelector('svg').classList.contains('hidden'),
    ).toBe(false);
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain('Use my location');
  });

  it('the geolocation hint shows the blocked or unsupported text, and is empty without a hint', () => {
    const hint = document.getElementById('geolocate-hint');
    renderSidebar(null, state({ geoHint: 'denied' }), {});
    expect(hint.textContent).toBe("Location is blocked. Enable it in your browser's site settings, or type a city.");
    renderSidebar(null, state({ geoHint: 'unsupported' }), {});
    expect(hint.textContent).toBe("This browser can't share your location. Type a city instead.");
    renderSidebar(null, state({ geoHint: null }), {});
    expect(hint.textContent).toBe('');
  });
});

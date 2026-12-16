// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { renderStepNav } from '../src/ui/stepNav.js';

const HREFS = { search: '#/?loc=Munich', resorts: '#/resorts?loc=Munich', resort: '#/resort/r1?loc=Munich' };

function shell() {
  document.body.innerHTML = `
    <div id="step-bar" hidden>
      <nav id="step-nav" aria-label="Steps"><ol>
        <li><a href="#/">Search</a></li>
        <li><a href="#/resorts">Resorts</a></li>
        <li><span>Resort</span></li>
      </ol></nav>
      <div id="search-summary"></div>
    </div>`;
  return document.getElementById('step-bar');
}

const items = (bar) => [...bar.querySelectorAll('#step-nav li')].map((li) => li.firstElementChild);

describe('renderStepNav', () => {
  let bar;
  beforeEach(() => {
    bar = shell();
  });

  it.each([
    ['search', 0],
    ['resorts', 1],
    ['resort', 2],
  ])('marks %s as the current step and no other', (step, index) => {
    renderStepNav(bar, { step }, HREFS);
    const els = items(bar);
    expect(els).toHaveLength(3);
    els.forEach((el, i) => {
      if (i === index) expect(el.getAttribute('aria-current')).toBe('step');
      else expect(el.hasAttribute('aria-current')).toBe(false);
    });
  });

  it('moves aria-current when the step changes', () => {
    renderStepNav(bar, { step: 'resort' }, HREFS);
    renderStepNav(bar, { step: 'resorts' }, HREFS);
    expect(bar.querySelectorAll('[aria-current]')).toHaveLength(1);
    expect(items(bar)[1].getAttribute('aria-current')).toBe('step');
  });

  it('takes every href from hrefs', () => {
    renderStepNav(bar, { step: 'resort' }, HREFS);
    const [search, resorts, resort] = items(bar);
    expect(search.tagName).toBe('A');
    expect(search.getAttribute('href')).toBe(HREFS.search);
    expect(resorts.getAttribute('href')).toBe(HREFS.resorts);
    expect(resort.tagName).toBe('A');
    expect(resort.getAttribute('href')).toBe(HREFS.resort);
    expect(items(bar).map((el) => el.textContent)).toEqual(['Search', 'Resorts', 'Resort']);
  });

  it('renders the Resort item as plain text without a resort href', () => {
    renderStepNav(bar, { step: 'resort' }, HREFS);
    renderStepNav(bar, { step: 'resorts' }, { ...HREFS, resort: null });
    const resort = items(bar)[2];
    expect(resort.tagName).toBe('SPAN');
    expect(resort.hasAttribute('href')).toBe(false);
    expect(resort.textContent).toBe('Resort');
  });

  it('hides the step bar on the search step and shows it otherwise', () => {
    renderStepNav(bar, { step: 'resorts' }, HREFS);
    expect(bar.hidden).toBe(false);
    renderStepNav(bar, { step: 'search' }, HREFS);
    expect(bar.hidden).toBe(true);
  });

  it.each(['legal', 'privacy', 'changelog'])('hides the step bar on the %s page', (step) => {
    renderStepNav(bar, { step: 'resort' }, HREFS);
    renderStepNav(bar, { step }, HREFS);
    expect(bar.hidden).toBe(true);
    renderStepNav(bar, { step: 'resort' }, HREFS);
    expect(bar.hidden).toBe(false);
  });

  it('builds the list when the static markup has no items', () => {
    bar.querySelector('ol').replaceChildren();
    renderStepNav(bar, { step: 'resorts' }, HREFS);
    expect(items(bar).map((el) => el.textContent)).toEqual(['Search', 'Resorts', 'Resort']);
  });

  it('keeps the existing summary sibling untouched', () => {
    renderStepNav(bar, { step: 'resorts' }, HREFS);
    expect(bar.querySelector('#search-summary')).not.toBeNull();
  });
});

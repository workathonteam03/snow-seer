// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { renderSearchSummary } from '../src/ui/searchSummary.js';

const MUNICH = { label: 'Munich', lat: 48.1374, lon: 11.5755 };
const STATE = { location: MUNICH, date: '2026-12-17', level: 'intermediate' };

describe('renderSearchSummary', () => {
  let box;
  beforeEach(() => {
    document.body.innerHTML = '<div id="search-summary"></div>';
    box = document.getElementById('search-summary');
  });

  it('shows location, day and skier level', () => {
    renderSearchSummary(box, STATE, { changeHref: '#/?loc=Munich' });
    expect(box.textContent).toContain('Munich · Thu 17 Dec · Intermediate');
  });

  it('links back to the search step', () => {
    renderSearchSummary(box, STATE, { changeHref: '#/?loc=Munich' });
    const link = box.querySelector('a');
    expect(link.textContent).toBe('Change search');
    expect(link.getAttribute('href')).toBe('#/?loc=Munich');
  });

  it('is empty without a location', () => {
    renderSearchSummary(box, STATE, { changeHref: '#/' });
    renderSearchSummary(box, { ...STATE, location: null }, { changeHref: '#/' });
    expect(box.childNodes).toHaveLength(0);
  });

  it('keeps a label with markup as text', () => {
    const label = '<img src=x onerror=alert(1)>Munich';
    renderSearchSummary(box, { ...STATE, location: { ...MUNICH, label } }, { changeHref: '#/' });
    expect(box.querySelector('img')).toBeNull();
    expect(box.textContent).toContain(`${label} · Thu 17 Dec · Intermediate`);
  });

  it('lets the place wrap and keeps the day and the level whole', () => {
    const label = 'Garmisch-Partenkirchen, Upper Bavaria, Germany';
    renderSearchSummary(box, { ...STATE, location: { ...MUNICH, label } }, { changeHref: '#/' });
    const [place, day, level] = box.querySelectorAll('p > span');
    expect(place.textContent).toBe(label);
    expect(place.classList.contains('wrap-anywhere')).toBe(true);
    expect(day.textContent).toBe('Thu 17 Dec');
    expect(day.classList.contains('whitespace-nowrap')).toBe(true);
    expect(level.textContent).toBe('Intermediate');
    expect(level.classList.contains('whitespace-nowrap')).toBe(true);
  });

  it('skips an empty part and its separator', () => {
    renderSearchSummary(box, { ...STATE, date: null }, { changeHref: '#/' });
    expect(box.querySelector('p').textContent).toBe('Munich · Intermediate');
  });

  it('makes the change link a 44 px link that stays on one line', () => {
    renderSearchSummary(box, STATE, { changeHref: '#/' });
    const link = box.querySelector('a');
    expect(link.classList.contains('min-h-11')).toBe(true);
    expect(link.classList.contains('whitespace-nowrap')).toBe(true);
  });

  it('replaces the previous summary on re-render', () => {
    renderSearchSummary(box, STATE, { changeHref: '#/' });
    renderSearchSummary(box, { ...STATE, level: 'beginner' }, { changeHref: '#/' });
    expect(box.querySelectorAll('a')).toHaveLength(1);
    expect(box.textContent).toContain('Munich · Thu 17 Dec · Beginner');
  });
});

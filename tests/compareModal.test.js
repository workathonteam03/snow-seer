// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { openCompareModal, closeCompareModal } from '../src/ui/compareModal.js';
import { evaluateConditions, scoreConditions } from '../src/lib/decision.js';

const day = (over = {}) => ({
  temperatureC: -5,
  snowfallCm: 5,
  windKmh: 10,
  visibilityM: 10000,
  rainMmH: 0,
  snowDepthCm: 80,
  ...over,
});
const makeRow = (id, name, conditions) => ({
  resort: { id, name, distanceKm: 7 },
  conditions,
  decision: evaluateConditions(conditions, 'intermediate'),
  score: scoreConditions(conditions, 'intermediate'),
  goldenDay:
    id === 'a' ? { date: '2026-12-17', status: 'GO', score: 88, snowfallCm: 8, windKmh: 12, powderAlarm: false } : null,
});

describe('compare modal', () => {
  let root;
  let opener;
  beforeEach(() => {
    document.body.innerHTML = '';
    root = document.createElement('div');
    opener = document.createElement('button');
    document.body.append(opener, root);
    opener.focus();
    openCompareModal(root, [makeRow('a', 'Alpha', day()), makeRow('b', 'Beta', null)], {
      date: '2026-12-15',
      returnFocusTo: opener,
    });
  });
  afterEach(() => closeCompareModal());

  it('opens with role=dialog and title', () => {
    const dialog = root.querySelector('[role="dialog"]');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('compare-title');
    expect(root.querySelector('#compare-title').textContent).toBe('Compare resorts – Tue 15 Dec');
  });

  it('shows two mini cards with ring and status pill', () => {
    const cards = root.querySelectorAll('[data-testid="compare-card"]');
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain('Alpha');
    expect(cards[0].querySelector('[role="img"]').getAttribute('aria-label')).toMatch(/^GO, score \d+ out of 100$/);
    expect(cards[1].querySelector('[role="img"]').getAttribute('aria-label')).toBe('No data');
    expect(cards[1].textContent).toContain('UNKNOWN');
  });

  it('shows each resort as a row-card with its name and distance, and no banner picture', () => {
    const cards = [...root.querySelectorAll('[data-testid="compare-card"]')];
    for (const card of cards) {
      expect(card.classList.contains('row-card')).toBe(true);
      expect(card.classList.contains('compare-card')).toBe(true);
      expect(card.querySelector('svg[preserveAspectRatio]')).toBeNull();
      expect(card.querySelector('.status')).not.toBeNull();
      expect(card.querySelector('.score-ring')).not.toBeNull();
    }
    expect(cards[0].querySelector('.wrap-anywhere').textContent).toBe('Alpha');
    expect(cards[0].querySelector('a')).toBeNull();
    expect(cards[0].querySelector('.resort-row__dist').textContent).toBe('7.0 km, straight line');
  });

  it('renders the table as a .compare-table with wrapping resort names', () => {
    const table = root.querySelector('table');
    expect(table.classList.contains('compare-table')).toBe(true);
    for (const th of table.querySelectorAll('thead th[scope="col"]:not(:first-child)')) {
      expect(th.classList.contains('wrap-anywhere')).toBe(true);
    }
    expect(table.querySelector('tbody').classList.contains('divide-y')).toBe(false);
  });

  it('names each resort by its English name, not its original name', () => {
    closeCompareModal();
    const a = makeRow('a', 'Uyazy-Tau', day());
    a.resort.originalName = 'Уязы-Тау';
    openCompareModal(root, [a, makeRow('b', 'Beta', null)], { date: '2026-12-15', returnFocusTo: opener });
    expect(root.querySelector('[data-testid="compare-card"]').textContent).toContain('Uyazy-Tau');
    expect([...root.querySelectorAll('thead th[scope="col"]')].map((th) => th.textContent)).toEqual([
      '',
      'Uyazy-Tau',
      'Beta',
    ]);
    expect(root.textContent).not.toContain('Уязы-Тау');
  });

  it('has a Score row and all original row labels', () => {
    const labels = [...root.querySelectorAll('tbody th')].map((th) => th.textContent);
    expect(labels).toEqual([
      'Distance (straight line)',
      'Temperature',
      'Snow 24 h',
      'Snow depth',
      'Wind',
      'Visibility',
      'Rain',
      'Status',
      'Score',
      'Golden ski day',
    ]);
    const scoreRow = [...root.querySelectorAll('tbody tr')].find(
      (tr) => tr.querySelector('th').textContent === 'Score',
    );
    const cells = [...scoreRow.querySelectorAll('td')].map((td) => td.textContent);
    expect(cells[0]).toMatch(/^\d+ \/ 100$/);
    expect(cells[1]).toBe('—');
  });

  it('shows a Forecast elevation row before Temperature when some row has one', () => {
    closeCompareModal();
    const alpha = { ...makeRow('a', 'Alpha', day()), forecastElevation: { m: 1568, basis: 'mid-mountain' } };
    openCompareModal(root, [alpha, makeRow('b', 'Beta', null)], { date: '2026-12-15', returnFocusTo: opener });
    const rows = [...root.querySelectorAll('tbody tr')];
    const at = rows.findIndex((tr) => tr.querySelector('th').textContent === 'Forecast elevation');
    expect(rows[at + 1].querySelector('th').textContent).toBe('Temperature');
    expect([...rows[at].querySelectorAll('td')].map((td) => td.textContent)).toEqual(['1,568 m', '—']);
  });

  it('distance and golden day values', () => {
    const cellsOf = (label) =>
      [
        ...[...root.querySelectorAll('tbody tr')]
          .find((tr) => tr.querySelector('th').textContent === label)
          .querySelectorAll('td'),
      ].map((td) => td.textContent);
    expect(cellsOf('Distance (straight line)')).toEqual(['7.0 km, straight line', '7.0 km, straight line']);
    expect(cellsOf('Golden ski day')).toEqual(['Thu 17 Dec', '—']);
  });

  it('focuses the close button', () => {
    const close = root.querySelector('button[aria-label="Close comparison"]');
    expect(document.activeElement).toBe(close);
    expect(close.querySelector('svg')).not.toBeNull();
  });

  it('Escape closes and returns focus', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('backdrop click closes', () => {
    const backdrop = root.firstElementChild;
    backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });

  it('a click inside the dialog keeps it open; the close button closes', () => {
    root.querySelector('[role="dialog"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(root.querySelector('[role="dialog"]')).not.toBeNull();
    root.querySelector('button[aria-label="Close comparison"]').click();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });
  it('shows Country/Lifts/Runs rows only when a compared resort has the fact; unknown is a dash, zero is 0', () => {
    const a = makeRow('a', 'Alpha', day());
    a.resort = { ...a.resort, country: 'AT', lifts: 0, runs: 5 };
    const b = makeRow('b', 'Beta', day());
    openCompareModal(root, [a, b], { date: '2026-12-15', returnFocusTo: opener });
    const labels = [...root.querySelectorAll('tbody th')].map((th) => th.textContent);
    expect(labels.slice(0, 4)).toEqual(['Distance (straight line)', 'Country', 'Lifts', 'Runs']);
    const cells = (l) =>
      [
        ...[...root.querySelectorAll('tbody tr')]
          .find((tr) => tr.querySelector('th').textContent === l)
          .querySelectorAll('td'),
      ].map((td) => td.textContent);
    expect(cells('Lifts')).toEqual(['0', '—']);
    expect(cells('Country')).toEqual(['Austria', '—']);
    expect(root.textContent).not.toContain('undefined');
    expect(document.activeElement).toBe(root.querySelector('button[aria-label="Close comparison"]'));
  });
});

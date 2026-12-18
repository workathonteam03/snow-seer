import { h, fmtValue, fmtDistance, fmtMetres } from './dom.js';
import { statusBadge, scoreRing } from './badges.js';
import { icon } from './icons.js';
import { mountainScene } from './illustrations.js';
import { formatDayLabel } from '../lib/dates.js';
import { resortFacts } from '../lib/resortFacts.js';

let cleanup = null;

/** Close the modal (if open) and return focus to the Compare button. */
export function closeCompareModal() {
  if (cleanup) cleanup();
}

const hasScore = (r) => typeof r.score === 'number' && r.decision.status !== 'UNKNOWN';

function miniCard(r) {
  return h(
    'div',
    { 'data-testid': 'compare-card', className: 'mini-card overflow-hidden' },
    h('div', { className: 'h-16' }, mountainScene({ variant: 'banner', seed: r.resort.id })),
    h(
      'div',
      { className: 'flex items-center justify-between gap-2 p-3' },
      h(
        'div',
        { className: 'min-w-0 space-y-1' },
        h('p', { className: 'truncate font-semibold' }, r.resort.name),
        statusBadge(r.decision.status),
      ),
      scoreRing(r.score, r.decision.status, { size: 'sm' }),
    ),
  );
}

/**
 * Side-by-side comparison of two rows. Closes on the close button, Esc or a backdrop click;
 * focus returns to `returnFocusTo`.
 */
export function openCompareModal(root, rows, { date, returnFocusTo }) {
  closeCompareModal();

  const lines = [
    ['Distance (straight line)', (r) => fmtDistance(r.resort.distanceKm)],
    ['Country', (r) => resortFacts(r.resort).country?.name ?? '—', (r) => resortFacts(r.resort).country !== undefined],
    ['Lifts', (r) => String(resortFacts(r.resort).lifts ?? '—'), (r) => resortFacts(r.resort).lifts !== undefined],
    ['Runs', (r) => String(resortFacts(r.resort).runs ?? '—'), (r) => resortFacts(r.resort).runs !== undefined],
    [
      'Forecast elevation',
      (r) => (r.forecastElevation ? fmtMetres(r.forecastElevation.m) : '—'),
      (r) => r.forecastElevation != null,
    ],
    ['Temperature', (r) => fmtValue(r.conditions?.temperatureC, 1, '°C')],
    ['Snow 24 h', (r) => fmtValue(r.conditions?.snowfallCm, 1, 'cm')],
    ['Snow depth', (r) => fmtValue(r.conditions?.snowDepthCm, 0, 'cm')],
    ['Wind', (r) => fmtValue(r.conditions?.windKmh, 0, 'km/h')],
    ['Visibility', (r) => fmtValue(r.conditions?.visibilityM, 0, 'm')],
    ['Rain', (r) => fmtValue(r.conditions?.rainMmH, 1, 'mm/h')],
    ['Status', (r) => statusBadge(r.decision.status)],
    ['Score', (r) => (hasScore(r) ? `${r.score} / 100` : '—')],
    ['Golden ski day', (r) => (r.goldenDay ? formatDayLabel(r.goldenDay.date) : '—')],
  ].filter(([, , has]) => !has || rows.some(has));

  const closeBtn = h('button', { type: 'button', className: 'btn-icon', 'aria-label': 'Close comparison' }, icon('x'));
  const table = h(
    'table',
    { className: 'w-full t-sm' },
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', { className: 'w-1/3 py-2 text-left muted', scope: 'col' }, ''),
        ...rows.map((r) => h('th', { className: 'py-2 text-left font-semibold', scope: 'col' }, r.resort.name)),
      ),
    ),
    h(
      'tbody',
      { className: 'divide-y divide-line' },
      ...lines.map(([label, get]) =>
        h(
          'tr',
          {},
          h('th', { className: 'py-1.5 text-left font-normal muted', scope: 'row' }, label),
          ...rows.map((r) => h('td', { className: 'py-1.5 tabular-nums' }, get(r))),
        ),
      ),
    ),
  );

  const dialog = h(
    'div',
    {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'compare-title',
      className: 'card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-5 sm:p-6',
      tabindex: '-1',
    },
    h(
      'div',
      { className: 'mb-4 flex items-center justify-between gap-2' },
      h(
        'h2',
        { id: 'compare-title', className: 'card-title flex items-center gap-2' },
        icon('compare'),
        `Compare resorts – ${formatDayLabel(date)}`,
      ),
      closeBtn,
    ),
    h('div', { className: 'mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2' }, ...rows.map(miniCard)),
    h('div', { className: 'overflow-x-auto' }, table),
  );
  const backdrop = h(
    'div',
    { className: 'dialog-scrim fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4' },
    dialog,
  );

  const onKey = (e) => {
    if (e.key === 'Escape') closeCompareModal();
  };
  cleanup = () => {
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
    cleanup = null;
    returnFocusTo?.focus();
  };
  closeBtn.addEventListener('click', closeCompareModal);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeCompareModal();
  });
  document.addEventListener('keydown', onKey);

  root.replaceChildren(backdrop);
  closeBtn.focus();
}

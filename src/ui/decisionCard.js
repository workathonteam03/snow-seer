import { h, fmtValue, fmtDistance, fmtForecastElevation } from './dom.js';
import { scoreRing, powderBadge } from './badges.js';
import { icon } from './icons.js';
import { mountainScene } from './illustrations.js';
import { formatDayLabel } from '../lib/dates.js';
import { SKIER_PROFILES } from '../lib/decision.js';
import { summarizeDecision } from '../lib/summary.js';
import { deriveHourlyHint } from '../lib/hourlyHint.js';
import { hourlyChart } from './hourlyChart.js';
import { openSkiMapLink } from './openSkiMapLink.js';
import { directionsUrl, websiteUrl } from '../lib/resortLinks.js';
import { resortFacts, countLabel } from '../lib/resortFacts.js';
import { emptyLocationPanel } from './emptyState.js';

const SEVERITY_ICON = {
  'no-go': ['xCircle', 'text-red-700'],
  caution: ['alertTriangle', 'text-amber-700'],
  go: ['checkCircle', 'text-green-700'],
  info: ['info', 'text-slate-600'],
};

// Summary tint per status (text -800 on -50: AA). Complete literal class names for Tailwind.
const SUMMARY_TINT = {
  GO: ['bg-green-50 text-green-800 ring-green-200', 'checkCircle'],
  CAUTION: ['bg-amber-50 text-amber-800 ring-amber-200', 'alertTriangle'],
  'NO-GO': ['bg-red-50 text-red-800 ring-red-200', 'xCircle'],
  UNKNOWN: ['bg-slate-100 text-slate-700 ring-slate-200', 'info'],
};

const CARD = 'overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-ice-200';

function tile(iconName, label, value) {
  return h(
    'div',
    { className: 'flex flex-col items-center gap-1 rounded-2xl bg-ice-50 px-2 py-3 text-center ring-1 ring-ice-200' },
    h('span', { className: 'text-navy-700' }, icon(iconName)),
    h('span', { className: 'text-base font-bold tabular-nums text-navy-900' }, value),
    h('span', { className: 'text-xs font-medium text-slate-600' }, label),
  );
}

/**
 * Banner line: country, lifts, runs (each when known) and the OpenSkiMap link; null when all are absent.
 */
function factsLine(resort) {
  const f = resortFacts(resort);
  const fact = (label, text) => h('span', {}, h('span', { className: 'sr-only' }, `${label}: `), text);
  const items = [
    f.country ? fact('Country', f.country.name) : null,
    f.lifts !== undefined ? fact('Lifts', countLabel(f.lifts, 'lift', 'lifts')) : null,
    f.runs !== undefined ? fact('Runs', countLabel(f.runs, 'run', 'runs')) : null,
    openSkiMapLink(resort, { variant: 'text' }),
  ].filter(Boolean);
  if (items.length === 0) return null;
  return h(
    'p',
    {
      'data-testid': 'resort-facts',
      className: 'mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/90',
    },
    ...items,
  );
}

const PILL =
  'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-navy-900 ring-1 ring-ice-200 hover:bg-ice-50';

function pill(testId, href, label, iconName, text) {
  return h(
    'a',
    {
      'data-testid': testId,
      href,
      target: '_blank',
      rel: 'noopener noreferrer',
      'aria-label': label,
      className: PILL,
    },
    icon(iconName, { className: 'h-4 w-4' }),
    text,
  );
}

/** Directions and website links of the resort, or null when neither has a URL. */
function linksRow(resort) {
  const directions = directionsUrl(resort);
  // Checked again here so a bad bundled value never becomes an href.
  const website = websiteUrl(resort.website);
  if (!directions && !website) return null;
  return h(
    'div',
    { 'data-testid': 'resort-links', className: 'flex flex-wrap items-center justify-center gap-2' },
    directions
      ? pill(
          'directions-link',
          directions,
          `Directions to ${resort.name} on Google Maps (opens in a new tab)`,
          'pin',
          'Directions',
        )
      : null,
    website
      ? pill('website-link', website, `Website of ${resort.name} (opens in a new tab)`, 'externalLink', 'Website')
      : null,
  );
}

function details(row, state) {
  const { resort, conditions: c, decision, goldenDay } = row;
  return h(
    'details',
    { id: 'decision-details', className: 'group border-t border-ice-200 px-5 py-3' },
    h(
      'summary',
      {
        className:
          'flex list-none items-center justify-between rounded-lg py-1 text-sm font-semibold text-navy-900 [&::-webkit-details-marker]:hidden',
      },
      'Details',
      icon('chevronDown', { className: 'h-4 w-4 transition-transform group-open:rotate-180' }),
    ),
    h(
      'div',
      { className: 'space-y-3 pt-2' },
      h(
        'ul',
        { className: 'space-y-1.5 text-sm text-navy-900' },
        ...decision.reasons.map((r) => {
          const [name, tone] = SEVERITY_ICON[r.severity] ?? SEVERITY_ICON.info;
          return h(
            'li',
            { className: 'flex items-start gap-2' },
            h('span', { className: `mt-0.5 ${tone}` }, icon(name, { className: 'h-4 w-4' })),
            r.message,
          );
        }),
      ),
      h(
        'dl',
        { className: 'grid grid-cols-2 gap-x-4 gap-y-1 text-sm' },
        ...[
          ['Temperature', fmtValue(c?.temperatureC, 1, '°C')],
          ['Feels like', fmtValue(c?.feelsLikeC, 1, '°C')],
          ['Fresh snow', fmtValue(c?.snowfallCm, 1, 'cm')],
          ['Snow depth', fmtValue(c?.snowDepthCm, 0, 'cm')],
          ['Wind', fmtValue(c?.windKmh, 0, 'km/h')],
          ['Gusts', fmtValue(c?.gustKmh, 0, 'km/h')],
          ['Visibility', fmtValue(c?.visibilityM, 0, 'm')],
          ['Rain', fmtValue(c?.rainMmH, 1, 'mm/h')],
        ].flatMap(([k, v]) => [
          h('dt', { className: 'text-slate-600' }, k),
          h('dd', { className: 'tabular-nums text-navy-900' }, v),
        ]),
      ),
      h(
        'p',
        { className: 'text-xs text-slate-600' },
        `${fmtDistance(resort.distanceKm)} · level ${SKIER_PROFILES[decision.level]?.label ?? decision.level} · ${formatDayLabel(state.date)}`,
      ),
      goldenDay
        ? h(
            'p',
            {
              className:
                'inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-800 ring-1 ring-indigo-200',
            },
            icon('star', { className: 'h-3.5 w-3.5' }),
            `Golden ski day: ${formatDayLabel(goldenDay.date)} (Match Score ${goldenDay.score}, ${fmtValue(goldenDay.snowfallCm, 1, 'cm')} snow)`,
          )
        : h('p', { className: 'text-xs text-slate-600' }, 'Golden ski day: none this week.'),
    ),
  );
}

/**
 * Decision card for the selected resort (the resort-detail step). `handlers.resortsHref` is the
 * "All resorts" link back to the ranked list. Both the card and the no-row placeholder render
 * `h2#decision-title[tabindex=-1]`, the focus target of the step.
 */
export function renderDecisionCard(container, state, handlers = {}) {
  const row = state.rows.find((r) => r.resort.id === state.selectedResortId);
  // Carry the Details open state across re-renders of the same resort (I5).
  const wasOpen = Boolean(container.querySelector('#decision-details')?.open);
  const sameResort = row != null && container.dataset.resortId === row.resort.id;
  // Carry the chart's crosshair hour and keyboard focus across re-renders of the same resort and date
  // (async setState calls re-render while a user hovers or arrows through the chart).
  const active = document.activeElement;
  const chartHadFocus = container.contains(active) && active?.dataset?.testid === 'hourly-svg';
  const titleHadFocus = container.contains(active) && active?.id === 'decision-title';
  const refocusTitle = () => {
    if (titleHadFocus) container.querySelector('#decision-title')?.focus();
  };
  const sameChart = sameResort && container.dataset.chartDate === state.date;
  const storedHour = container.dataset.chartHour;
  const activeHour = sameChart && storedHour !== undefined && storedHour !== '' ? Number(storedHour) : null;
  if (!sameChart) delete container.dataset.chartHour;

  if (!row) {
    delete container.dataset.resortId;
    delete container.dataset.chartHour;
    delete container.dataset.chartDate;
    // No location yet (null or missing): ask for one instead of pointing at an empty list.
    if (state.location == null) {
      container.replaceChildren(
        emptyLocationPanel({ onFocusLocation: handlers.onFocusLocation, locating: Boolean(state.loading?.location) }),
      );
      return;
    }
    container.replaceChildren(
      h(
        'div',
        { className: `${CARD} p-5` },
        h(
          'h2',
          { id: 'decision-title', tabindex: '-1', className: 'text-lg font-bold text-navy-900' },
          state.loading?.resorts || state.loading?.weather ? 'Loading resort…' : 'Resort not found',
        ),
      ),
    );
    refocusTitle();
    return;
  }

  const { resort, conditions: c, decision, score, powderAlarm } = row;
  const status = decision.status;
  const [tint, tintIcon] = SUMMARY_TINT[status] ?? SUMMARY_TINT.UNKNOWN;
  const hasScore = typeof score === 'number' && status !== 'UNKNOWN';
  const hourly = row.hourly ?? null;
  const elevationText = fmtForecastElevation(row.forecastElevation);
  const onActiveHour = (hour) => {
    if (hour === null) delete container.dataset.chartHour;
    else container.dataset.chartHour = String(hour);
  };
  const chart = hourlyChart(hourly, {
    level: state.level,
    hint: deriveHourlyHint(hourly, state.level),
    activeHour,
    onActiveHour,
  });
  const where = state.location?.label
    ? `${fmtDistance(resort.distanceKm)} from ${state.location.label}`
    : fmtDistance(resort.distanceKm);

  const banner = h(
    'div',
    { className: 'relative min-h-40 overflow-hidden sm:min-h-44' },
    h('div', { className: 'absolute inset-0' }, mountainScene({ variant: 'banner', seed: resort.id })),
    h('div', { className: 'absolute inset-0 bg-gradient-to-b from-navy-950/85 via-navy-900/50 to-transparent' }),
    h(
      'div',
      { className: 'on-dark relative p-4' },
      // Own navy backing: snow caps can reach the text, and the scrim alone is too thin there (AA over snow).
      // It also wraps long unbroken names instead of letting the banner clip them.
      h(
        'div',
        { className: 'w-fit max-w-full wrap-anywhere rounded-2xl bg-navy-950/75 px-3 py-2' },
        h(
          'h2',
          { id: 'decision-title', tabindex: '-1', className: 'text-2xl font-bold tracking-tight text-white' },
          resort.name,
        ),
        resort.originalName
          ? h('p', { 'data-testid': 'original-name', className: 'text-sm text-white/90' }, resort.originalName)
          : null,
        powderAlarm ? powderBadge() : null,
        h(
          'p',
          { className: 'mt-1 flex items-center gap-1.5 text-sm text-white/90' },
          icon('pin', { className: 'h-4 w-4 shrink-0' }),
          `${where} · ${formatDayLabel(state.date)}`,
        ),
        factsLine(resort),
      ),
    ),
  );

  const card = h(
    'div',
    { className: CARD },
    banner,
    h(
      'div',
      { className: 'space-y-4 p-5' },
      h(
        'div',
        { className: 'flex flex-col items-center gap-1' },
        scoreRing(score, status, { size: 'lg' }),
        h(
          'p',
          { 'data-testid': 'score-line', className: 'text-sm font-semibold tabular-nums text-slate-600' },
          hasScore ? `${score} / 100` : '– · No data',
        ),
      ),
      h(
        'div',
        { 'data-testid': 'stat-tiles', className: 'grid grid-cols-2 gap-2 sm:grid-cols-4' },
        tile('thermometer', 'Temperature', fmtValue(c?.temperatureC, 1, '°C')),
        tile('wind', 'Wind', fmtValue(c?.windKmh, 0, 'km/h')),
        tile('snow', 'Fresh snow', fmtValue(c?.snowfallCm, 1, 'cm')),
        tile('depth', 'Snow depth', fmtValue(c?.snowDepthCm, 0, 'cm')),
      ),
      elevationText
        ? h(
            'p',
            { 'data-testid': 'forecast-elevation', className: 'text-center text-xs text-slate-600' },
            elevationText,
          )
        : null,
      h(
        'p',
        {
          'data-testid': 'decision-summary',
          className: `flex items-start gap-2 rounded-2xl px-4 py-3 text-sm font-medium ring-1 ${tint}`,
        },
        icon(tintIcon, { className: 'mt-0.5 h-4 w-4 shrink-0' }),
        summarizeDecision(decision),
      ),
      chart,
      linksRow(resort),
      h(
        'a',
        {
          href: handlers.resortsHref,
          className:
            'flex w-full items-center justify-center gap-2 rounded-full bg-navy-900 px-5 py-3 text-sm font-semibold text-white hover:bg-navy-800',
        },
        'All resorts',
        icon('arrowRight', { className: 'h-4 w-4' }),
      ),
      h(
        'p',
        { className: 'flex items-center justify-center gap-1.5 text-xs text-slate-600' },
        icon('info', { className: 'h-4 w-4' }),
        'Check official lift status before leaving.',
      ),
    ),
    details(row, state),
  );

  container.replaceChildren(card);
  container.dataset.resortId = resort.id;
  container.dataset.chartDate = state.date;
  if (sameResort && wasOpen) container.querySelector('#decision-details').open = true;
  if (chartHadFocus && sameResort) container.querySelector('[data-testid="hourly-svg"]')?.focus();
  refocusTitle();
}

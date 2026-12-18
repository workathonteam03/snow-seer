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

// Ink-on-white tone of each reason's icon (the ink shades of the status colours). Complete literal class names.
const SEVERITY_ICON = {
  'no-go': ['xCircle', 'text-nogo-ink'],
  caution: ['alertTriangle', 'text-maybe-ink'],
  go: ['checkCircle', 'text-go-ink'],
  info: ['info', 'text-ink-muted'],
};

// The summary box per status: the .summary modifier (tint ground, status ink text) and its icon.
const SUMMARY_TINT = {
  GO: ['summary--go', 'checkCircle'],
  CAUTION: ['summary--maybe', 'alertTriangle'],
  'NO-GO': ['summary--nogo', 'xCircle'],
  UNKNOWN: ['summary--unknown', 'info'],
};

const CARD = 'card decision-card overflow-hidden p-0';

function tile(iconName, label, value) {
  return h(
    'div',
    { className: 'tile' },
    h('span', { className: 'text-ink-muted' }, icon(iconName)),
    h('span', { className: 'tile__value' }, value),
    h('span', { className: 'tile__label' }, label),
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
      className: 'mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 t-sm muted',
    },
    ...items,
  );
}

const PILL = 'btn btn--ghost';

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
    { id: 'decision-details', className: 'group border-t border-line px-5 py-3 sm:px-6' },
    h(
      'summary',
      {
        className:
          'flex min-h-11 list-none items-center justify-between rounded-lg py-1 text-sm font-semibold [&::-webkit-details-marker]:hidden',
      },
      'Details',
      icon('chevronDown', { className: 'h-4 w-4 transition-transform group-open:rotate-180' }),
    ),
    h(
      'div',
      { className: 'space-y-3 pt-2' },
      h(
        'ul',
        { className: 'space-y-1.5 text-sm' },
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
        ].flatMap(([k, v]) => [h('dt', { className: 'muted' }, k), h('dd', { className: 'tabular-nums' }, v)]),
      ),
      h(
        'p',
        { className: 't-xs muted' },
        `${fmtDistance(resort.distanceKm)} · level ${SKIER_PROFILES[decision.level]?.label ?? decision.level} · ${formatDayLabel(state.date)}`,
      ),
      goldenDay
        ? h(
            'p',
            { className: 'golden-line flex items-center gap-1.5 t-sm font-medium' },
            icon('star', { className: 'h-4 w-4 shrink-0' }),
            `Golden ski day: ${formatDayLabel(goldenDay.date)} (Match Score ${goldenDay.score}, ${fmtValue(goldenDay.snowfallCm, 1, 'cm')} snow)`,
          )
        : h('p', { className: 't-xs muted' }, 'Golden ski day: none this week.'),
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
        { className: 'card' },
        h(
          'h2',
          { id: 'decision-title', tabindex: '-1', className: 'card-title' },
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
    h(
      'div',
      { className: 'relative p-4' },
      // Own light plate: snow caps can reach the text (AA over the scene needs the plate, .scene-plate).
      // It also wraps long unbroken names instead of letting the banner clip them.
      h(
        'div',
        { className: 'scene-plate w-fit max-w-full wrap-anywhere px-3 py-2' },
        h('h2', { id: 'decision-title', tabindex: '-1', className: 't-xl' }, resort.name),
        resort.originalName
          ? h('p', { 'data-testid': 'original-name', className: 't-sm muted' }, resort.originalName)
          : null,
        powderAlarm ? powderBadge() : null,
        h(
          'p',
          { className: 'mt-1 flex items-center gap-1.5 t-sm muted' },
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
      { className: 'space-y-4 p-5 sm:p-6' },
      h(
        'div',
        { className: 'flex flex-col items-center gap-1' },
        scoreRing(score, status, { size: 'lg' }),
        h(
          'p',
          { 'data-testid': 'score-line', className: 't-sm font-semibold num muted' },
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
        ? h('p', { 'data-testid': 'forecast-elevation', className: 'text-center t-xs muted' }, elevationText)
        : null,
      h(
        'p',
        {
          'data-testid': 'decision-summary',
          className: `summary ${tint} flex items-start gap-2 t-sm font-medium`,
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
          className: 'btn btn--ghost w-full',
        },
        // arrowRight turned around: the icon set has no arrowLeft.
        icon('arrowRight', { className: 'h-4 w-4 rotate-180' }),
        'All resorts',
      ),
      h(
        'p',
        { className: 'flex items-center justify-center gap-1.5 t-xs muted' },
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

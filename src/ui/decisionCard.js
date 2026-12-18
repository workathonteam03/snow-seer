import { h, fmtValue, fmtDistance, fmtForecastElevation } from './dom.js';
import { scoreRing, powderBadge } from './badges.js';
import { icon } from './icons.js';
import { formatDayLabel } from '../lib/dates.js';
import { statusLabel } from '../lib/statusLabel.js';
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

// The verdict word's modifier per status; any other status reads "No data". Complete literal class names.
const VERDICT_CLASS = { GO: 'verdict--go', CAUTION: 'verdict--maybe', 'NO-GO': 'verdict--nogo' };

const levelLabel = (level) => SKIER_PROFILES[level]?.label ?? level;

const CARD = 'card decision-card';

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
 * Facts line of the name block: country, lifts, runs (each when known) and the OpenSkiMap link; null when all are absent.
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
      className: 'decision-verdict__source t-sm muted',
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
    { 'data-testid': 'resort-links', className: 'flex flex-wrap items-center justify-start gap-2' },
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
    { id: 'decision-details', className: 'group border-t border-line' },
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
        `${fmtDistance(resort.distanceKm)} · level ${levelLabel(decision.level)} · ${formatDayLabel(state.date)}`,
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
 * Decision card for the selected resort (the resort-detail step): the name block with the resort's links, the
 * verdict (ring and word), the stats, the hourly chart and Details. The way back to the ranked list is the page's
 * own "All resorts" button, not part of the card. Both the card and the no-row placeholder render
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

  const level = levelLabel(decision.level ?? state.level);

  // Name block: the resort's identity and links. It wraps long unbroken names (wrap-anywhere) and must never
  // clip them: no truncation, line clamp or fixed height anywhere between the title and the card.
  const nameBlock = h(
    'div',
    { className: 'decision-verdict__name wrap-anywhere' },
    h('h2', { id: 'decision-title', tabindex: '-1', className: 't-xl' }, resort.name),
    resort.originalName
      ? h('p', { 'data-testid': 'original-name', className: 't-sm muted' }, resort.originalName)
      : null,
    powderAlarm ? h('p', { className: 'decision-verdict__alarm' }, powderBadge()) : null,
    h(
      'p',
      { className: 'flex items-start gap-1.5 t-sm muted' },
      icon('pin', { className: 'mt-0.5 h-4 w-4 shrink-0' }),
      `${where} · ${formatDayLabel(state.date)}`,
    ),
    factsLine(resort),
    linksRow(resort),
  );

  // Verdict block: the ring and the big word. The word is text, so the status never relies on colour alone.
  const verdictBlock = h(
    'div',
    { className: 'decision-verdict__verdict' },
    scoreRing(score, status, { size: 'lg' }),
    h(
      'div',
      { className: 'decision-verdict__word' },
      h(
        'p',
        {
          'data-testid': 'verdict-word',
          className: `verdict ${VERDICT_CLASS[status] ?? 'verdict--unknown'}`,
        },
        VERDICT_CLASS[status] ? statusLabel(status) : 'No data',
      ),
      h(
        'p',
        { 'data-testid': 'score-line', className: 't-sm muted' },
        `${hasScore ? '' : 'No data · '}Match Score for ${level}`,
      ),
    ),
  );

  const stats = h(
    'section',
    { className: 'decision-stats' },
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
      'div',
      { className: 'decision-stats__foot' },
      h(
        'p',
        {
          'data-testid': 'decision-summary',
          className: `summary ${tint} flex items-start gap-2 t-sm font-medium`,
        },
        icon(tintIcon, { className: 'mt-0.5 h-4 w-4 shrink-0' }),
        summarizeDecision(decision),
      ),
      h(
        'p',
        { className: 'flex items-start gap-2 t-xs muted' },
        icon('info', { className: 'h-4 w-4 shrink-0' }),
        'Check official lift status before leaving.',
      ),
    ),
  );

  const card = h(
    'div',
    { className: CARD },
    h('section', { className: 'decision-verdict' }, nameBlock, verdictBlock),
    stats,
    chart,
    details(row, state),
  );

  container.replaceChildren(card);
  container.dataset.resortId = resort.id;
  container.dataset.chartDate = state.date;
  if (sameResort && wasOpen) container.querySelector('#decision-details').open = true;
  if (chartHadFocus && sameResort) container.querySelector('[data-testid="hourly-svg"]')?.focus();
  refocusTitle();
}

// Hourly ski-day chart: four stacked metric cards (temperature, snowfall, wind, visibility) in one responsive SVG
// on a shared 08–17 axis, with the level's limits in each card's header (drawn as lines only when near the data),
// a hint marker, a crosshair + readout bar and a table alternative.
//
// Geometry: no viewBox. Every horizontal coordinate is a percentage of the SVG width; every vertical coordinate
// and font size is in px, so text keeps its real size at any width.
import { h, fmtValue } from './dom.js';
import { svgEl, icon } from './icons.js';
import { PALETTE } from './palette.js';
import { SKIER_PROFILES } from '../lib/decision.js';
import { CHART_HOURS } from '../config.js';

export const CHART_COLORS = Object.freeze({
  line: PALETTE['navy-700'],
  snow: PALETTE['sky-mid'],
  caution: PALETTE.ring.CAUTION,
  noGo: PALETTE.ring['NO-GO'],
  cautionText: PALETTE['amber-800'],
  noGoText: PALETTE['red-800'],
  card: PALETTE.white,
  band: PALETTE['ice-100'],
  grid: PALETTE['ice-200'],
  axisText: PALETTE['slate-600'],
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pad2 = (n) => String(n).padStart(2, '0');
const hh = (hour) => `${pad2(hour)}:00`;

const LEFT_PCT = 11;
const RIGHT_PCT = 2;
const PLOT_PCT = 100 - LEFT_PCT - RIGHT_PCT;
const STEP_PCT = PLOT_PCT / (CHART_HOURS.to - CHART_HOURS.from + 1);
const HEADER_H = 38;
const HEADER_H_NOLEGEND = 22;
const PLOT_H = 60;
const CARD_GAP = 8;
const COLLAPSED_H = 30;
const COLLAPSED_NOTE_H = 46;
const AXIS_H = 20;
const TEXT_X = 10;
const VIS_CAP_M = 10000;
const PANELS = ['temperature', 'snow', 'wind', 'visibility'];
const FIELD = { temperature: 'temperatureC', snow: 'snowfallCm', wind: 'windKmh', visibility: 'visibilityM' };

// Columns are centred in equal slots, so the first and last dots keep half a slot of room. Returns a percentage.
const x = (hour) => LEFT_PCT + (hour - CHART_HOURS.from) * STEP_PCT + STEP_PCT / 2;
const pc = (n) => `${n.toFixed(2)}%`;
const fmtNum = (n) => String(Math.round(n * 10) / 10);
const round6 = (n) => Math.round(n * 1e6) / 1e6;

let captionSeq = 0;

const text = (attrs, content) =>
  svgEl(
    'text',
    { 'font-size': 11, fill: CHART_COLORS.axisText, 'font-family': 'inherit', ...attrs },
    document.createTextNode(content),
  );
const tspan = (attrs, content) => svgEl('tspan', attrs, document.createTextNode(content));

function profileFor(level) {
  const p = SKIER_PROFILES[level];
  if (!p) throw new RangeError(`Unknown skier level: ${level}`);
  return p;
}

const STEPS = [0.5, 1, 2, 5, 10, 20, 50];
const DEFAULT_DOMAIN = { temperature: [-10, 0], snow: [0, 1], wind: [0, 20], visibility: [0, 10] };

/** The panel's limits in the unit of its scale (visibility in km). */
function thresholdsFor(panel, p) {
  if (panel === 'temperature') return [{ kind: 'cold', value: p.noGoCold }];
  if (panel === 'wind')
    return [
      { kind: 'caution', value: p.cautionWind },
      { kind: 'nogo', value: p.noGoWind },
    ];
  if (panel === 'visibility') return [{ kind: 'lowvis', value: p.lowVisibility / 1000 }];
  return [];
}

function dataDomain(panel, known) {
  if (!known.length) return [...DEFAULT_DOMAIN[panel]];
  const max = Math.max(...known);
  if (panel === 'temperature') {
    let lo = Math.min(...known) - 1;
    let hi = max + 1;
    if (hi - lo < 6) {
      const mid = (lo + hi) / 2;
      lo = mid - 3;
      hi = mid + 3;
    }
    return [lo, hi];
  }
  if (panel === 'snow') return [0, Math.max(1, max)];
  if (panel === 'wind') return [0, Math.max(10, max * 1.2)];
  return [0, 10];
}

/**
 * Own y domain per panel: `{ lo, hi, ticks[3], lines, band }`. A limit becomes a line only when it is near the
 * data (within half the data span beyond it); the ideal band only when it covers part of the plot, not all of it.
 * `values` are in the scale's unit (visibility in km, already capped at 10).
 */
export function panelScale(panel, values, profile) {
  const known = values.filter(isNum);
  let [lo, hi] = dataDomain(panel, known);
  const span = hi - lo;
  const lines = [];
  for (const t of thresholdsFor(panel, profile)) {
    if (t.value < lo - 0.5 * span || t.value > hi + 0.5 * span) continue;
    lines.push(t);
    if (panel === 'visibility') continue;
    if (t.value > hi) hi = t.value + 0.05 * span;
    else if (t.value < lo) lo = t.value - 0.05 * span;
  }
  if (panel !== 'visibility') {
    const s = STEPS.find((step) => (hi - lo) / step <= 4) ?? 100;
    lo = round6(Math.floor(lo / s + 1e-9) * s);
    hi = round6(Math.ceil(hi / s - 1e-9) * s);
    // An even step count keeps the middle tick a whole step, so its label stays short enough for narrow screens.
    if (Math.round((hi - lo) / s) % 2) hi = round6(hi + s);
  }
  let band = null;
  if (panel === 'temperature') {
    const from = Math.max(profile.idealMinTemp, lo);
    const to = Math.min(profile.idealMaxTemp, hi);
    if (from < to && (from > lo || to < hi)) band = { from, to };
  }
  return { lo, hi, ticks: [lo, round6((lo + hi) / 2), hi], lines, band };
}

/** Header content from the raw values (visibility in m): title, range, limits legend, snowfall collapse. */
export function panelSummary(panel, values, profile) {
  const known = values.filter(isNum);
  const lo = known.length ? Math.min(...known) : null;
  const hi = known.length ? Math.max(...known) : null;
  let title;
  let range = 'no data';
  let legend = [];
  let collapsed = false;
  let collapsedText;
  let collapsedNote;
  if (panel === 'temperature') {
    title = 'Temperature';
    if (known.length) {
      const a = Math.round(lo);
      const b = Math.round(hi);
      range = a === b ? `${a} °C` : `${a} to ${b} °C`;
    }
    legend = [
      {
        kind: 'ideal',
        value: profile.idealMinTemp,
        text: `ideal ${profile.idealMinTemp} to ${profile.idealMaxTemp}`,
        tone: 'band',
      },
      { kind: 'cold', value: profile.noGoCold, text: `limit ${profile.noGoCold}`, tone: 'nogo' },
    ];
  } else if (panel === 'snow') {
    title = 'Snowfall';
    if (known.length) range = `max ${hi.toFixed(1)} cm/h · ${known.reduce((sum, v) => sum + v, 0).toFixed(1)} cm`;
    collapsed = known.length > 0 && known.every((v) => v === 0);
    if (collapsed) {
      collapsedText = 'No snowfall expected';
      if (known.length < values.length) collapsedNote = 'Some hours have no data';
    }
  } else if (panel === 'wind') {
    title = 'Wind';
    if (known.length) {
      const a = Math.round(lo);
      const b = Math.round(hi);
      range = a === b ? `${a} km/h` : `${a}–${b} km/h`;
    }
    legend = [
      { kind: 'caution', value: profile.cautionWind, text: `caution ${profile.cautionWind}`, tone: 'caution' },
      { kind: 'nogo', value: profile.noGoWind, text: `limit ${profile.noGoWind} km/h`, tone: 'nogo' },
    ];
  } else {
    title = 'Visibility';
    if (known.length) {
      const km = (m) => (m >= VIS_CAP_M ? '10+' : fmtNum(m / 1000));
      const a = km(lo);
      const b = km(hi);
      range = a === b ? `${b} km` : `${a}–${b} km`;
    }
    legend = [
      {
        kind: 'lowvis',
        value: profile.lowVisibility,
        text: `below ${profile.lowVisibility / 1000} km = caution`,
        tone: 'caution',
      },
    ];
  }
  return {
    title,
    range,
    legend,
    collapsed,
    ...(collapsed ? { collapsedText, ...(collapsedNote ? { collapsedNote } : {}) } : {}),
  };
}

/** Line marks: one polyline per run of >= 2 known hours (in the nested plot svg), a dot per known hour (outer svg). */
function lineMarks(hours, values, y, plotTop) {
  const runs = [];
  let run = [];
  hours.forEach((s, i) => {
    if (isNum(values[i]))
      run.push(`${(((x(s.hour) - LEFT_PCT) / PLOT_PCT) * 100).toFixed(3)},${(y(values[i]) - plotTop).toFixed(2)}`);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  });
  if (run.length) runs.push(run);
  const polylines = runs
    .filter((r) => r.length >= 2)
    .map((r) =>
      svgEl('polyline', {
        points: r.join(' '),
        fill: 'none',
        stroke: CHART_COLORS.line,
        'stroke-width': 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'vector-effect': 'non-scaling-stroke',
      }),
    );
  const dots = hours.flatMap((s, i) =>
    isNum(values[i])
      ? [
          svgEl('circle', {
            'data-hour': s.hour,
            cx: pc(x(s.hour)),
            cy: y(values[i]),
            r: 3,
            fill: CHART_COLORS.line,
            stroke: PALETTE.white,
            'stroke-width': 1.5,
          }),
        ]
      : [],
  );
  return { polylines, dots };
}

const TONE_FILL = { caution: CHART_COLORS.cautionText, nogo: CHART_COLORS.noGoText, band: CHART_COLORS.axisText };
const LINE_COLOR = {
  cold: CHART_COLORS.noGo,
  caution: CHART_COLORS.caution,
  nogo: CHART_COLORS.noGo,
  lowvis: CHART_COLORS.caution,
};

function legendText(top, legend) {
  const t = svgEl('text', {
    'data-role': 'panel-legend',
    x: TEXT_X,
    y: top + 31,
    'font-size': 11,
    'font-family': 'inherit',
    fill: CHART_COLORS.axisText,
  });
  legend.forEach((item, i) => {
    if (i) t.append(tspan({ fill: CHART_COLORS.axisText }, ' · '));
    const attrs =
      item.kind === 'ideal'
        ? { 'data-band-legend': 'ideal' }
        : { 'data-threshold': item.kind, 'data-value': item.value };
    t.append(tspan({ ...attrs, fill: TONE_FILL[item.tone] }, item.text));
  });
  return t;
}

function panelGroup(panel, top, hours, p, hint) {
  const raw = hours.map((s) => s[FIELD[panel]]);
  const summary = panelSummary(panel, raw, p);
  const g = svgEl('g', { 'data-panel': panel });
  const label = tspan({ 'data-role': 'panel-label', 'font-weight': 600, fill: PALETTE['navy-900'] }, summary.title);

  if (summary.collapsed) {
    g.setAttribute('data-collapsed', 'true');
    const cardH = summary.collapsedNote ? COLLAPSED_NOTE_H : COLLAPSED_H;
    g.append(
      svgEl('rect', {
        'data-role': 'card',
        x: 0,
        y: top,
        width: '100%',
        height: cardH,
        rx: 10,
        fill: CHART_COLORS.card,
        stroke: CHART_COLORS.grid,
      }),
      svgEl(
        'text',
        {
          'data-role': 'panel-header',
          x: TEXT_X,
          y: top + 19,
          'font-size': 13,
          'font-family': 'inherit',
          fill: PALETTE['navy-900'],
        },
        label,
      ),
      text({ 'data-role': 'collapsed', x: TEXT_X + 74, y: top + 19, 'font-size': 12 }, summary.collapsedText),
    );
    if (summary.collapsedNote)
      g.append(text({ 'data-role': 'collapsed-note', x: TEXT_X, y: top + 37, 'font-size': 12 }, summary.collapsedNote));
    return { g, y: null, values: raw, height: cardH, collapsed: true, label: summary.collapsedText };
  }

  const values = panel === 'visibility' ? raw.map((v) => (isNum(v) ? Math.min(v, VIS_CAP_M) : v)) : raw;
  const unit = panel === 'visibility' ? 1000 : 1;
  const scale = panelScale(
    panel,
    values.map((v) => (isNum(v) ? v / unit : v)),
    p,
  );
  const { lo, hi } = scale;
  const headerH = summary.legend.length ? HEADER_H : HEADER_H_NOLEGEND;
  const plotTop = top + headerH;
  const base = plotTop + PLOT_H - 4;
  const height = headerH + PLOT_H + 4;
  const y = (v) => base - ((v / unit - lo) / (hi - lo)) * (base - plotTop);
  const x1 = pc(LEFT_PCT);
  const x2 = pc(100 - RIGHT_PCT);

  g.append(
    svgEl('rect', {
      'data-role': 'card',
      x: 0,
      y: top,
      width: '100%',
      height,
      rx: 10,
      fill: CHART_COLORS.card,
      stroke: CHART_COLORS.grid,
    }),
    svgEl(
      'text',
      {
        'data-role': 'panel-header',
        x: TEXT_X,
        y: top + 16,
        'font-size': 13,
        'font-family': 'inherit',
        fill: PALETTE['navy-900'],
      },
      label,
      tspan({ 'data-role': 'panel-summary', dx: 6, 'font-size': 12, fill: CHART_COLORS.axisText }, summary.range),
    ),
  );
  if (summary.legend.length) g.append(legendText(top, summary.legend));

  for (const t of scale.ticks)
    g.append(svgEl('line', { x1, x2, y1: y(t * unit), y2: y(t * unit), stroke: CHART_COLORS.grid, 'stroke-width': 1 }));
  scale.ticks.forEach((t, i) => {
    const role = i === 2 ? 'max' : i === 0 ? 'min' : 'tick';
    const attrs = { 'data-role': role, x: pc(LEFT_PCT - 1), y: y(t * unit) + 4, 'text-anchor': 'end' };
    if (role === 'max') attrs['data-y'] = plotTop;
    g.append(text(attrs, panel === 'visibility' && role === 'max' ? '10+' : fmtNum(t)));
  });

  // Level context first (under the data).
  if (scale.band) {
    g.append(
      svgEl('rect', {
        'data-band': 'ideal',
        x: x1,
        width: pc(PLOT_PCT),
        y: y(scale.band.to),
        height: y(scale.band.from) - y(scale.band.to),
        fill: CHART_COLORS.band,
      }),
    );
  }
  const limitValue = Object.fromEntries(summary.legend.map((item) => [item.kind, item.value]));
  for (const line of scale.lines) {
    if (panel === 'wind' && line.kind === 'caution') {
      g.append(
        svgEl('rect', {
          'data-shade': 'caution',
          x: x1,
          width: pc(PLOT_PCT),
          y: plotTop,
          height: y(line.value * unit) - plotTop,
          fill: CHART_COLORS.caution,
          'fill-opacity': 0.08,
        }),
      );
    }
    g.append(
      svgEl('line', {
        'data-threshold-line': line.kind,
        'data-value': limitValue[line.kind],
        x1,
        x2,
        y1: y(line.value * unit),
        y2: y(line.value * unit),
        stroke: LINE_COLOR[line.kind],
        'stroke-width': 1.5,
        'stroke-dasharray': '4 3',
      }),
    );
  }
  g.append(svgEl('line', { x1, x2, y1: base, y2: base, stroke: CHART_COLORS.axisText, 'stroke-width': 1 }));

  // Data marks.
  if (panel === 'snow') {
    const w = STEP_PCT * 0.56;
    hours.forEach((s, i) => {
      if (!isNum(values[i])) return;
      const yTop = y(values[i]);
      g.append(
        svgEl('rect', {
          'data-hour': s.hour,
          x: pc(x(s.hour) - w / 2),
          y: yTop,
          width: pc(w),
          height: Math.max(0, base - yTop),
          rx: 2,
          fill: CHART_COLORS.snow,
        }),
      );
    });
  } else {
    const { polylines, dots } = lineMarks(hours, values, y, plotTop);
    const plot = svgEl(
      'svg',
      {
        'data-role': 'plot',
        x: x1,
        y: plotTop,
        width: pc(PLOT_PCT),
        height: PLOT_H,
        viewBox: `0 0 100 ${PLOT_H}`,
        preserveAspectRatio: 'none',
        overflow: 'visible',
      },
      ...polylines,
    );
    g.append(plot, ...dots);
  }

  // Missing samples: a faint dashed tick on the baseline, never a 0 mark.
  hours.forEach((s, i) => {
    if (isNum(values[i])) return;
    g.append(
      svgEl('line', {
        'data-nodata': s.hour,
        x1: pc(x(s.hour) - 1.2),
        x2: pc(x(s.hour) + 1.2),
        y1: base - 2,
        y2: base - 2,
        stroke: CHART_COLORS.axisText,
        'stroke-width': 1,
        'stroke-dasharray': '2 2',
        opacity: 0.6,
      }),
    );
  });

  if (hint?.factor === panel && hint.hour != null) {
    const mx = x(hint.hour);
    const right = mx > 50;
    g.append(
      svgEl(
        'g',
        { 'data-testid': 'hint-marker', 'data-hour': hint.hour },
        svgEl('line', {
          x1: pc(mx),
          x2: pc(mx),
          y1: plotTop,
          y2: base,
          stroke: CHART_COLORS.line,
          'stroke-width': 1.5,
          'stroke-dasharray': '2 2',
        }),
        text(
          {
            x: pc(mx),
            y: plotTop + 11,
            dx: right ? -4 : 4,
            'text-anchor': right ? 'end' : 'start',
            'font-weight': 700,
            fill: PALETTE['navy-900'],
          },
          hh(hint.hour),
        ),
      ),
    );
  }
  return { g, y, values, height, collapsed: false, label: `${summary.title} ${summary.range}` };
}

const tipValue = (v, digits, unit) => (isNum(v) ? `${v.toFixed(digits)} ${unit}` : 'no data');

function tooltipText(s) {
  const vis = isNum(s.visibilityM) ? s.visibilityM / 1000 : null;
  return `${hh(s.hour)} · ${tipValue(s.temperatureC, 1, '°C')} · snow ${tipValue(s.snowfallCm, 1, 'cm')} · wind ${tipValue(s.windKmh, 0, 'km/h')} · visibility ${tipValue(vis, 1, 'km')}`;
}

function header(p) {
  return h(
    'figcaption',
    { className: 'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1' },
    h(
      'div',
      {},
      h('h3', { className: 'text-base font-bold text-navy-900' }, 'Hour by hour'),
      h(
        'p',
        { className: 'text-xs text-slate-600' },
        `${hh(CHART_HOURS.from)}–${hh(CHART_HOURS.to)} local time · limits for ${p.label}`,
      ),
    ),
    h(
      'span',
      { className: 'rounded-full bg-ice-50 px-2.5 py-0.5 text-xs font-semibold text-navy-900 ring-1 ring-ice-200' },
      p.label,
    ),
  );
}

function table(hours, captionId, p) {
  return h(
    'details',
    { 'data-testid': 'hourly-table-details', className: 'text-sm' },
    h(
      'summary',
      { className: 'cursor-pointer rounded-lg py-1 text-xs font-semibold text-navy-900' },
      'Show hourly table',
    ),
    // Only the table scrolls when its columns are wider than the card; focusable so the keyboard can scroll it.
    h(
      'div',
      {
        'data-testid': 'hourly-table-scroll',
        className: 'mt-2 overflow-x-auto',
        tabindex: '0',
        role: 'region',
        'aria-labelledby': captionId,
      },
      h(
        'table',
        { className: 'w-full text-left text-xs tabular-nums text-navy-900' },
        h(
          'caption',
          { id: captionId, className: 'pb-1 text-left text-xs text-slate-600' },
          `Hourly forecast ${hh(CHART_HOURS.from)} to ${hh(CHART_HOURS.to)} (local time), limits for ${p.label}`,
        ),
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            ...['Hour', 'Temperature (°C)', 'Snowfall (cm)', 'Wind (km/h)', 'Visibility (km)'].map((t) =>
              h('th', { scope: 'col', className: 'py-1 pr-2 font-semibold' }, t),
            ),
          ),
        ),
        h(
          'tbody',
          {},
          ...hours.map((s) =>
            h(
              'tr',
              { className: 'border-t border-ice-200' },
              h('th', { scope: 'row', className: 'py-1 pr-2 font-medium' }, hh(s.hour)),
              h('td', { className: 'py-1 pr-2' }, fmtValue(s.temperatureC, 1)),
              h('td', { className: 'py-1 pr-2' }, fmtValue(s.snowfallCm, 1)),
              h('td', { className: 'py-1 pr-2' }, fmtValue(s.windKmh, 0)),
              h('td', { className: 'py-1 pr-2' }, fmtValue(isNum(s.visibilityM) ? s.visibilityM / 1000 : null, 1)),
            ),
          ),
        ),
      ),
    ),
  );
}

/**
 * The hourly chart for one resort and date. `hours`: sliceDayHours samples (or null); `hint`: deriveHourlyHint
 * result; `activeHour`: the hour to show the crosshair at; `onActiveHour(hour|null)` reports every change.
 */
export function hourlyChart(hours, { level, hint, activeHour = null, onActiveHour } = {}) {
  const p = profileFor(level);
  const figure = h(
    'figure',
    { 'data-testid': 'hourly-chart', className: 'hourly-chart space-y-3 rounded-2xl bg-white p-3 ring-1 ring-ice-200' },
    header(p),
  );

  if (!Array.isArray(hours) || hours.length === 0) {
    figure.append(
      h(
        'p',
        { 'data-testid': 'hourly-empty', className: 'text-sm text-slate-600' },
        'No hourly forecast for this date.',
      ),
    );
    return figure;
  }

  const hintText = hint?.text ?? '';
  figure.append(
    h(
      'p',
      {
        'data-testid': 'hourly-hint',
        className:
          'flex items-start gap-2 rounded-xl bg-ice-50 px-3 py-2 text-sm font-medium text-navy-900 ring-1 ring-ice-200',
      },
      icon('info', { className: 'mt-0.5 h-4 w-4 shrink-0' }),
      hintText,
    ),
  );

  const captionId = `hourly-caption-${(captionSeq += 1)}`;
  const panels = [];
  let top = 0;
  for (const panel of PANELS) {
    const pg = panelGroup(panel, top, hours, p, hint);
    panels.push(pg);
    top += pg.height + CARD_GAP;
  }
  const chartBottom = top - CARD_GAP;
  const xAxis = svgEl(
    'g',
    { 'data-axis': 'x' },
    ...hours.map((s) => text({ x: pc(x(s.hour)), y: chartBottom + 14, 'text-anchor': 'middle' }, pad2(s.hour))),
  );
  const activeLayer = svgEl('g', { 'data-layer': 'active', 'pointer-events': 'none' });
  const hours0 = hours[0].hour;
  const hoursN = hours[hours.length - 1].hour;
  const hitRects = hours.map((s) =>
    svgEl('rect', {
      'data-col': s.hour,
      x: pc(x(s.hour) - STEP_PCT / 2),
      y: 0,
      width: pc(STEP_PCT),
      height: chartBottom,
      fill: 'transparent',
      style: 'cursor: pointer',
    }),
  );

  const svg = svgEl(
    'svg',
    {
      'data-testid': 'hourly-svg',
      width: '100%',
      height: chartBottom + AXIS_H,
      class: 'block w-full overflow-visible',
      tabindex: '0',
      role: 'img',
      'aria-label': `Hourly forecast ${hh(CHART_HOURS.from)} to ${hh(CHART_HOURS.to)}: ${hintText} ${panels.map((pg) => pg.label).join('; ')}. Use the arrow keys to read each hour.`,
      'aria-describedby': captionId,
    },
    ...panels.map((pg) => pg.g),
    xAxis,
    activeLayer,
    ...hitRects,
  );

  const tooltip = h('div', {
    'data-testid': 'hourly-tooltip',
    'aria-hidden': 'true',
    hidden: true,
    className: 'rounded-lg bg-navy-900 px-2.5 py-1.5 text-xs font-medium tabular-nums text-white shadow-md',
  });
  const readout = h('div', { 'data-testid': 'hourly-readout', className: 'min-h-[2.75rem] sm:min-h-[2rem]' }, tooltip);
  const live = h('p', { className: 'sr-only', role: 'status', 'aria-live': 'polite', 'data-testid': 'hourly-live' });

  let active = null;
  function paint() {
    activeLayer.replaceChildren();
    if (active === null) {
      tooltip.hidden = true;
      return;
    }
    const s = hours.find((sample) => sample.hour === active);
    const cx = pc(x(active));
    activeLayer.append(
      svgEl('line', {
        'data-testid': 'crosshair',
        'data-hour': active,
        x1: cx,
        x2: cx,
        y1: 0,
        y2: chartBottom,
        stroke: PALETTE['navy-900'],
        'stroke-width': 1,
        opacity: 0.5,
      }),
    );
    for (const pg of panels) {
      const v = pg.values[hours.indexOf(s)];
      if (pg.collapsed || !isNum(v)) continue;
      activeLayer.append(
        svgEl('circle', {
          'data-active-dot': pg.g.dataset.panel,
          cx,
          cy: pg.y(v),
          r: 5,
          fill: pg.g.dataset.panel === 'snow' ? CHART_COLORS.snow : CHART_COLORS.line,
          stroke: PALETTE.white,
          'stroke-width': 2,
        }),
      );
    }
    tooltip.textContent = tooltipText(s);
    tooltip.hidden = false;
  }

  function setActive(hour, { announce = false } = {}) {
    const next = hour === null ? null : Math.min(hoursN, Math.max(hours0, hour));
    if (next === active) return;
    active = next;
    paint();
    if (announce) live.textContent = active === null ? '' : tooltipText(hours.find((s) => s.hour === active));
    onActiveHour?.(active);
  }

  for (const rect of hitRects) {
    const hour = Number(rect.dataset.col);
    for (const type of ['pointerenter', 'mouseenter', 'click']) rect.addEventListener(type, () => setActive(hour));
  }
  const leave = () => {
    if (document.activeElement !== svg) setActive(null);
  };
  svg.addEventListener('pointerleave', leave);
  svg.addEventListener('mouseleave', leave);
  // Leaving by Tab (or clicking elsewhere) clears the hour unless the pointer is still on the chart.
  // Checked a microtask later: a card re-render removes the focused svg (which may fire blur), and the
  // carried-over hour must survive that.
  svg.addEventListener('blur', () => {
    queueMicrotask(() => {
      if (svg.isConnected && document.activeElement !== svg && !svg.matches(':hover')) setActive(null);
    });
  });
  svg.addEventListener('focus', () => {
    if (active === null) setActive(hours0, { announce: true });
  });
  svg.addEventListener('keydown', (event) => {
    const moves = {
      ArrowRight: () => (active === null ? hours0 : active + 1),
      ArrowLeft: () => (active === null ? hours0 : active - 1),
      Home: () => hours0,
      End: () => hoursN,
      Escape: () => null,
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    setActive(move(), { announce: true });
  });

  if (activeHour !== null && hours.some((s) => s.hour === activeHour)) {
    active = activeHour;
    paint();
  }

  figure.append(
    h('div', { className: 'space-y-2' }, readout, h('div', { className: 'relative' }, svg)),
    live,
    table(hours, captionId, p),
  );
  return figure;
}

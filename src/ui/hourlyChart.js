// Hourly ski-day chart: four stacked panels (temperature, snowfall, wind, visibility) on one 08–17 axis,
// with the level's limits as threshold lines, a hint marker, a crosshair + tooltip and a table alternative.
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
  band: PALETTE['ice-100'],
  grid: PALETTE['ice-200'],
  axisText: PALETTE['slate-600'],
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pad2 = (n) => String(n).padStart(2, '0');
const hh = (hour) => `${pad2(hour)}:00`;

const VB_W = 640;
const LEFT = 64;
const RIGHT = 24;
const STEP = (VB_W - LEFT - RIGHT) / (CHART_HOURS.to - CHART_HOURS.from + 1);
const PANEL_H = 76;
const LABEL_H = 18;
const PLOT_H = 48;
const AXIS_H = 22;
const VIS_CAP_M = 10000;
const PANELS = ['temperature', 'snow', 'wind', 'visibility'];
const VB_H = PANELS.length * PANEL_H + AXIS_H;
const FIELD = { temperature: 'temperatureC', snow: 'snowfallCm', wind: 'windKmh', visibility: 'visibilityM' };
const PANEL_LABEL = { temperature: 'Temperature °C', snow: 'Snowfall cm/h', wind: 'Wind km/h', visibility: 'Visibility km' };

// Columns are centred in equal slots, so the first and last dots keep half a slot of room.
const x = (hour) => LEFT + (hour - CHART_HOURS.from) * STEP + STEP / 2;
const fmtNum = (n) => String(Math.round(n * 10) / 10);

let captionSeq = 0;

const text = (attrs, content) =>
  svgEl('text', { 'font-size': 10, fill: CHART_COLORS.axisText, 'font-family': 'inherit', ...attrs }, document.createTextNode(content));

function profileFor(level) {
  const p = SKIER_PROFILES[level];
  if (!p) throw new RangeError(`Unknown skier level: ${level}`);
  return p;
}

/** y domain per panel, from the data and the level's limits. */
function domainFor(panel, values, p) {
  const known = values.filter(isNum);
  if (panel === 'temperature') {
    return [Math.min(...known, p.idealMinTemp) - 2, Math.max(...known, p.idealMaxTemp) + 2];
  }
  if (panel === 'snow') return [0, Math.max(1, ...known)];
  if (panel === 'wind') return [0, Math.max(p.noGoWind + 10, ...known)];
  return [0, VIS_CAP_M];
}

/** Line marks: one polyline per run of >= 2 known hours, a dot per known hour. */
function lineMarks(hours, values, xy) {
  const runs = [];
  let run = [];
  hours.forEach((s, i) => {
    if (isNum(values[i])) run.push(`${x(s.hour)},${xy(values[i])}`);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  });
  if (run.length) runs.push(run);
  const lines = runs
    .filter((r) => r.length >= 2)
    .map((r) => svgEl('polyline', { points: r.join(' '), fill: 'none', stroke: CHART_COLORS.line, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  const dots = hours.flatMap((s, i) =>
    isNum(values[i]) ? [svgEl('circle', { 'data-hour': s.hour, cx: x(s.hour), cy: xy(values[i]), r: 3, fill: CHART_COLORS.line, stroke: PALETTE.white, 'stroke-width': 1.5 })] : [],
  );
  return [...lines, ...dots];
}

function threshold(kind, value, yPos, color, label, x1 = LEFT, x2 = VB_W - RIGHT) {
  return svgEl(
    'g',
    { 'data-threshold': kind, 'data-value': value },
    svgEl('line', { x1, x2, y1: yPos, y2: yPos, stroke: color, 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }),
    label ? text({ x: x2 - 2, y: yPos - 3, 'text-anchor': 'end', 'font-size': 9 }, label) : null,
  );
}

function panelGroup(panel, index, hours, p, hint) {
  const top = index * PANEL_H;
  const plotTop = top + LABEL_H;
  const base = plotTop + PLOT_H;
  const raw = hours.map((s) => s[FIELD[panel]]);
  const values = panel === 'visibility' ? raw.map((v) => (isNum(v) ? Math.min(v, VIS_CAP_M) : v)) : raw;
  const [lo, hi] = domainFor(panel, values, p);
  const y = (v) => base - ((v - lo) / (hi - lo)) * PLOT_H;

  const g = svgEl('g', { 'data-panel': panel });
  g.append(
    text({ 'data-role': 'panel-label', x: LEFT, y: top + 12, 'font-size': 11, 'font-weight': 600 }, PANEL_LABEL[panel]),
    svgEl('line', { x1: LEFT, x2: VB_W - RIGHT, y1: plotTop, y2: plotTop, stroke: CHART_COLORS.grid, 'stroke-width': 1 }),
  );

  // Level context first (under the data).
  if (panel === 'temperature') {
    const bandTop = y(Math.min(p.idealMaxTemp, hi));
    const bandBottom = y(Math.max(p.idealMinTemp, lo));
    g.append(svgEl('rect', { 'data-band': 'ideal', x: LEFT, width: VB_W - LEFT - RIGHT, y: bandTop, height: Math.max(0, bandBottom - bandTop), fill: CHART_COLORS.band }));
    if (p.noGoCold >= lo && p.noGoCold <= hi) g.append(threshold('cold', p.noGoCold, y(p.noGoCold), CHART_COLORS.noGo, `limit ${p.noGoCold}`));
  }
  if (panel === 'wind') {
    g.append(
      svgEl('rect', { 'data-shade': 'caution', x: LEFT, width: VB_W - LEFT - RIGHT, y: plotTop, height: y(p.cautionWind) - plotTop, fill: CHART_COLORS.caution, 'fill-opacity': 0.08 }),
      threshold('caution', p.cautionWind, y(p.cautionWind), CHART_COLORS.caution, `${p.label} caution ${p.cautionWind}`, LEFT, (LEFT + VB_W - RIGHT) / 2),
      threshold('nogo', p.noGoWind, y(p.noGoWind), CHART_COLORS.noGo, `limit ${p.noGoWind}`),
    );
  }
  if (panel === 'visibility') g.append(threshold('lowvis', p.lowVisibility, y(p.lowVisibility), CHART_COLORS.caution, '1 km'));

  // Min / max ticks and baseline.
  const maxLabel = panel === 'visibility' ? '10+ km' : fmtNum(hi);
  const minLabel = panel === 'visibility' ? '0' : fmtNum(lo);
  g.append(
    text({ 'data-role': 'max', 'data-y': plotTop, x: LEFT - 6, y: plotTop + 4, 'text-anchor': 'end' }, maxLabel),
    text({ 'data-role': 'min', x: LEFT - 6, y: base, 'text-anchor': 'end' }, minLabel),
    svgEl('line', { x1: LEFT, x2: VB_W - RIGHT, y1: base, y2: base, stroke: CHART_COLORS.axisText, 'stroke-width': 1 }),
  );

  // Data marks.
  if (panel === 'snow') {
    const w = STEP * 0.56;
    hours.forEach((s, i) => {
      if (!isNum(values[i])) return;
      const yTop = y(values[i]);
      g.append(svgEl('rect', { 'data-hour': s.hour, x: x(s.hour) - w / 2, y: yTop, width: w, height: Math.max(0, base - yTop), rx: 2, fill: CHART_COLORS.snow }));
    });
  } else {
    g.append(...lineMarks(hours, values, y));
  }

  // Missing samples: a faint dashed tick on the baseline, never a 0 mark.
  hours.forEach((s, i) => {
    if (isNum(values[i])) return;
    g.append(svgEl('line', { 'data-nodata': s.hour, x1: x(s.hour) - 6, x2: x(s.hour) + 6, y1: base - 2, y2: base - 2, stroke: CHART_COLORS.axisText, 'stroke-width': 1, 'stroke-dasharray': '2 2', opacity: 0.6 }));
  });

  if (hint?.factor === panel && hint.hour != null) {
    const mx = x(hint.hour);
    g.append(
      svgEl(
        'g',
        { 'data-testid': 'hint-marker', 'data-hour': hint.hour },
        svgEl('line', { x1: mx, x2: mx, y1: plotTop, y2: base, stroke: CHART_COLORS.line, 'stroke-width': 1.5, 'stroke-dasharray': '2 2' }),
        text({ x: mx + 4, y: top + 12, 'font-size': 10, 'font-weight': 600, fill: PALETTE['navy-900'] }, hh(hint.hour)),
      ),
    );
  }
  return { g, y, values, plotTop, base };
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
      h('p', { className: 'text-xs text-slate-600' }, `${hh(CHART_HOURS.from)}–${hh(CHART_HOURS.to)} local time · limits for ${p.label}`),
    ),
    h('span', { className: 'rounded-full bg-ice-50 px-2.5 py-0.5 text-xs font-semibold text-navy-900 ring-1 ring-ice-200' }, p.label),
  );
}

function table(hours, captionId, p) {
  return h(
    'details',
    { 'data-testid': 'hourly-table-details', className: 'text-sm' },
    h('summary', { className: 'cursor-pointer rounded-lg py-1 text-xs font-semibold text-navy-900' }, 'Show hourly table'),
    h(
      'table',
      { className: 'mt-2 w-full text-left text-xs tabular-nums text-navy-900' },
      h('caption', { id: captionId, className: 'pb-1 text-left text-xs text-slate-600' }, `Hourly forecast ${hh(CHART_HOURS.from)} to ${hh(CHART_HOURS.to)} (local time), limits for ${p.label}`),
      h(
        'thead',
        {},
        h('tr', {}, ...['Hour', 'Temperature (°C)', 'Snowfall (cm)', 'Wind (km/h)', 'Visibility (km)'].map((t) => h('th', { scope: 'col', className: 'py-1 pr-2 font-semibold' }, t))),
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
  );
}

/**
 * The hourly chart for one resort and date. `hours`: sliceDayHours samples (or null); `hint`: deriveHourlyHint
 * result; `activeHour`: the hour to show the crosshair at; `onActiveHour(hour|null)` reports every change.
 */
export function hourlyChart(hours, { level, hint, activeHour = null, onActiveHour } = {}) {
  const p = profileFor(level);
  const figure = h('figure', { 'data-testid': 'hourly-chart', className: 'hourly-chart space-y-3 rounded-2xl bg-white p-3 ring-1 ring-ice-200' }, header(p));

  if (!Array.isArray(hours) || hours.length === 0) {
    figure.append(h('p', { 'data-testid': 'hourly-empty', className: 'text-sm text-slate-600' }, 'No hourly forecast for this date.'));
    return figure;
  }

  const hintText = hint?.text ?? '';
  figure.append(
    h(
      'p',
      { 'data-testid': 'hourly-hint', className: 'flex items-start gap-2 rounded-xl bg-ice-50 px-3 py-2 text-sm font-medium text-navy-900 ring-1 ring-ice-200' },
      icon('info', { className: 'mt-0.5 h-4 w-4 shrink-0' }),
      hintText,
    ),
  );

  const captionId = `hourly-caption-${(captionSeq += 1)}`;
  const panels = PANELS.map((panel, i) => panelGroup(panel, i, hours, p, hint));
  const chartBottom = PANELS.length * PANEL_H;
  const xAxis = svgEl(
    'g',
    { 'data-axis': 'x' },
    ...hours.map((s) => text({ x: x(s.hour), y: chartBottom + 12, 'text-anchor': 'middle', 'font-size': 10 }, pad2(s.hour))),
  );
  const activeLayer = svgEl('g', { 'data-layer': 'active', 'pointer-events': 'none' });
  const hours0 = hours[0].hour;
  const hoursN = hours[hours.length - 1].hour;
  const hitRects = hours.map((s) =>
    svgEl('rect', { 'data-col': s.hour, x: x(s.hour) - STEP / 2, y: 0, width: STEP, height: chartBottom, fill: 'transparent', style: 'cursor: pointer' }),
  );

  const svg = svgEl(
    'svg',
    {
      'data-testid': 'hourly-svg',
      viewBox: `0 0 ${VB_W} ${VB_H}`,
      class: 'h-auto w-full',
      tabindex: '0',
      role: 'img',
      'aria-label': `Hourly forecast ${hh(CHART_HOURS.from)} to ${hh(CHART_HOURS.to)}: ${hintText} Use the arrow keys to read each hour.`,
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
    className: 'pointer-events-none absolute top-1 z-10 whitespace-nowrap rounded-lg bg-navy-900 px-2.5 py-1.5 text-xs font-medium tabular-nums text-white shadow-md',
  });
  const live = h('p', { className: 'sr-only', role: 'status', 'aria-live': 'polite', 'data-testid': 'hourly-live' });

  let active = null;
  function paint() {
    activeLayer.replaceChildren();
    if (active === null) {
      tooltip.hidden = true;
      return;
    }
    const s = hours.find((sample) => sample.hour === active);
    const cx = x(active);
    activeLayer.append(svgEl('line', { 'data-testid': 'crosshair', 'data-hour': active, x1: cx, x2: cx, y1: 0, y2: chartBottom, stroke: PALETTE['navy-900'], 'stroke-width': 1, opacity: 0.5 }));
    for (const pg of panels) {
      const v = pg.values[hours.indexOf(s)];
      if (!isNum(v)) continue;
      activeLayer.append(svgEl('circle', { 'data-active-dot': pg.g.dataset.panel, cx, cy: pg.y(v), r: 5, fill: pg.g.dataset.panel === 'snow' ? CHART_COLORS.snow : CHART_COLORS.line, stroke: PALETTE.white, 'stroke-width': 2 }));
    }
    tooltip.textContent = tooltipText(s);
    const pct = (n) => `${((n / VB_W) * 100).toFixed(2)}%`;
    // The tooltip is about half the chart wide: once the crosshair is past the middle, anchor it on the
    // left of the crosshair so it never overflows (and never flashes a scrollbar on) the wrapper.
    if (cx > VB_W / 2) {
      tooltip.style.left = '';
      tooltip.style.right = pct(VB_W - cx + 8);
    } else {
      tooltip.style.right = '';
      tooltip.style.left = pct(cx + 8);
    }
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
    h('div', { className: 'overflow-x-auto' }, h('div', { className: 'relative min-w-[34rem]' }, svg, tooltip)),
    live,
    table(hours, captionId, p),
  );
  return figure;
}

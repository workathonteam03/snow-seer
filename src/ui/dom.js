/**
 * Tiny element builder. Text goes through text nodes only, never HTML (Invariant 6).
 * `props`: className, attributes (string values), `on<Event>` listeners, `dataset`,
 * and the boolean properties hidden/disabled/checked.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'className') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function')
      el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'hidden' || key === 'disabled' || key === 'checked') el[key] = Boolean(value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** "—" for unknown values, otherwise the number with `digits` decimals and an optional unit. */
export function fmtValue(value, digits = 1, unit = '') {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const text = value.toFixed(digits);
  return unit ? `${text} ${unit}` : text;
}

/** Distance with an honest label: "12.3 km, straight line", or "—" for an unknown value. */
export function fmtDistance(km) {
  const text = fmtValue(km, 1, 'km');
  return text === '—' ? text : `${text}, straight line`;
}

/** Whole metres, grouped like the resort profile sentence: "1,568 m". */
export function fmtMetres(m) {
  return `${new Intl.NumberFormat('en-GB').format(Math.round(m))} m`;
}

/** The caption naming the height the ski values are for (see `forecastElevationOf`), or `null` without one. */
export function fmtForecastElevation(fe) {
  if (!fe) return null;
  return `Forecast for ${fmtMetres(fe.m)} (${fe.basis === 'mid-mountain' ? 'mid-mountain' : 'resort location'})`;
}

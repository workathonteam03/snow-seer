// Pure road-safety assessment for the resort area on one date (README "Road safety").
import { summarizeDay } from './weather.js';

/** WMO weather codes for freezing drizzle (56, 57) and freezing rain (66, 67). */
export const FREEZING_CODES = Object.freeze([56, 57, 66, 67]);
/** Snow chains are recommended from this whole-day fresh snowfall (cm). */
export const CHAINS_CM = 20;
/** Rain at a temperature inside this range (°C, inclusive) can freeze on the road. */
export const BLACK_ICE_TEMP = Object.freeze({ min: -2, max: 1 });

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const fmt = (n) => String(Math.round(n * 10) / 10);
const ADVICE = 'This warning is for the resort area – check road reports for your route';
const MAX_LISTED_HOURS = 3;

/**
 * Black ice and snow chains for every hour of the calendar day `isoDate` (00–23, people drive up
 * early). Null when the forecast has no hours for that date. Chains use
 * `summarizeDay(...).snowfallDayCm`, the calendar-day sum (one calendar-day snowfall truth); the
 * decision uses the 16:00 window.
 */
export function assessRoadSafety(forecast, isoDate) {
  const h = forecast?.hourly;
  const time = h?.time;
  if (!Array.isArray(time)) return null;
  const at = (field, i) => (Array.isArray(h[field]) ? h[field][i] : undefined);

  let byCode = false;
  let byRain = false;
  const hours = new Set();
  let found = false;
  time.forEach((t, i) => {
    if (typeof t !== 'string' || !t.startsWith(`${isoDate}T`)) return;
    found = true;
    const code = at('weather_code', i);
    const rain = at('rain', i);
    const temp = at('temperature_2m', i);
    const codeHit = isNum(code) && FREEZING_CODES.includes(code);
    const rainHit = isNum(rain) && rain > 0 && isNum(temp) && temp >= BLACK_ICE_TEMP.min && temp <= BLACK_ICE_TEMP.max;
    if (codeHit) byCode = true;
    if (rainHit) byRain = true;
    if (codeHit || rainHit) hours.add(t.slice(11, 16));
  });
  if (!found) return null;

  const blackIce = byCode || byRain;
  const blackIceCause =
    byCode && byRain ? 'both' : byCode ? 'freezing-precipitation' : byRain ? 'rain-near-zero' : null;
  const blackIceHours = [...hours].sort();
  const snowfallCm = summarizeDay(forecast, isoDate)?.snowfallDayCm ?? null;
  const snowChains = isNum(snowfallCm) && snowfallCm >= CHAINS_CM;

  const alerts = [];
  if (blackIce) {
    const listed = blackIceHours.slice(0, MAX_LISTED_HOURS).join(', ');
    const more = blackIceHours.length > MAX_LISTED_HOURS ? '…' : '';
    alerts.push({
      code: 'ROAD_BLACK_ICE',
      level: 'danger',
      title: 'HIGH RISK OF BLACK ICE',
      message: `Freezing rain or drizzle, or rain near 0 °C, expected in the resort area (around ${listed}${more}). ${ADVICE}.`,
    });
  }
  if (snowChains) {
    alerts.push({
      code: 'ROAD_SNOW_CHAINS',
      level: 'warning',
      title: 'SNOW CHAINS RECOMMENDED',
      message: `${fmt(snowfallCm)} cm of fresh snow expected in the resort area. ${ADVICE}; local authorities decide whether chains are required.`,
    });
  }

  return { date: isoDate, blackIce, blackIceCause, blackIceHours, snowChains, snowfallCm, alerts };
}

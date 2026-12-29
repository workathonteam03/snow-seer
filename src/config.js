// Central configuration. Numbers that are planner decisions (see README) live here.

/**
 * Most resorts listed (and weather-checked) per load: all when this many or fewer lie within the effective radius,
 * else `NEAREST_KEPT` nearest plus the largest of the rest. The Overpass fallback keeps the nearest.
 */
export const RESORT_LIMIT = 30;

/**
 * Nearest resorts always kept when a radius holds more than `RESORT_LIMIT`; the rest of the list goes to the
 * largest (most lifts).
 */
export const NEAREST_KEPT = 10;

/** Two same-named areas this close are one resort; the one with more lifts stands for it. */
export const SAME_NAME_AREA_KM = 15;

/** Below this many listed resorts a wider radius is suggested; exclusive, because five are already enough to compare. */
export const FEW_RESORTS = 5;

/** Near search radius in metres; first search step (spec). */
export const SEARCH_RADIUS_M = 50000;

/** Widening resort search steps in metres; the search stops at the first ring with a resort. */
export const SEARCH_RADII_M = Object.freeze([50000, 100000, 200000, 400000]);

/** Ski hours (local resort time, inclusive). */
export const SKI_HOURS = Object.freeze({ from: 9, to: 16 });

/** Hourly chart window (local resort time, inclusive). */
export const CHART_HOURS = Object.freeze({ from: 8, to: 17 });

/** Forecast window: today … today + (FORECAST_DAYS - 1) (D5). */
export const FORECAST_DAYS = 7;

/** Days of history requested only as input to the fresh-snow sum; never shown. */
export const PAST_DAYS = 2;

/** A loaded forecast this old (or from an earlier local day) is fetched again on the next user action or tab return (#43). */
export const FORECAST_MAX_AGE_MS = 60 * 60 * 1000;

export const GEO_TIMEOUT_MS = 8000;

/** City search: results asked for per geocoder request, and the cap on the shown list. */
export const GEOCODE_RESULT_COUNT = 10;

/** A searched place with a bundled ski area within this radius is listed first. */
export const PLACE_SKI_NEARBY_KM = 25;

/** How long a search waits for the ski data, after the geocoder answered, before it skips that ordering. */
export const SKI_RANK_WAIT_MS = 1500;

/** How long a notice that closes by itself stays (ms). Errors and system warnings persist. */
export const NOTICE_TIMEOUT_MS = Object.freeze({ info: 4000, success: 4000, warning: 7000 });
/** At most this many notices show at once; the oldest is evicted first (non-errors before errors). */
export const NOTICE_MAX = 3;
export const DEBOUNCE_MS = 600;
export const MIN_QUERY_LEN = 2;

export const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
export const OPEN_METEO_GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
export const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';
/** Short, because the locate spinner waits for it; on timeout the label falls back to 'My location'. */
export const REVERSE_GEOCODE_TIMEOUT_MS = 3000;
/** Overpass mirrors, tried in order only when the bundled OpenSkiMap dataset fails to load or is empty. */
export const OVERPASS_URLS = Object.freeze([
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]);
/** Timeout per Overpass mirror. */
export const OVERPASS_TIMEOUT_MS = 10000;

/** Company data shown in the footer and the Legal notice. null = not known yet (not shown; fill in the real value and it appears). */
export const COMPANY = Object.freeze({
  name: 'The Snowflow Orchestrators',
  legalForm: null, // 'OOD' (ООД, several owners) or 'EOOD' (ЕООД, one owner) – not decided
  city: 'Sofia',
  country: 'Bulgaria',
  email: 'info@thesnowfloworchestrators.eu',
  registeredAddress: null, // street address in Sofia
  uic: null, // UIC / ЕИК from the Bulgarian Commercial Register
  vatNumber: null, // BG + UIC once VAT-registered
  managingDirector: null,
});

/** Optional external links used by the footer (JS only: index.html must stay free of URLs). */
export const ATTRIBUTION_URLS = Object.freeze({
  openMeteo: 'https://open-meteo.com/',
  ccBy40: 'https://creativecommons.org/licenses/by/4.0/',
  osmCopyright: 'https://www.openstreetmap.org/copyright',
  openSkiMap: 'https://openskimap.org',
});

/** Safety disclaimer shown in the footer. */
export const SAFETY_DISCLAIMER =
  'Forecasts can be wrong. Always check the local avalanche bulletin and resort information before you go.';

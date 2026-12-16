// English Wikidata labels for scripts/update-resorts.mjs, with a committed cache file
// (scripts/wikidata-labels.json) so later and offline runs produce the same names.
import { readFile, writeFile } from 'node:fs/promises';

export const WIKIDATA_BATCH = 50;
const API_URL = 'https://www.wikidata.org/w/api.php';

/** `ids` in consecutive slices of at most `size`. */
export function chunk(ids, size = WIKIDATA_BATCH) {
  const out = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

/**
 * `{Qid: English label or null}` for `ids`, one sequential `wbgetentities` request per batch.
 * `null` records "no English label" (or a missing entity) so it is cached and not fetched again.
 * Throws `Wikidata request failed: HTTP <status>` on an HTTP error or an unexpected JSON shape.
 */
export async function fetchWikidataLabels(ids, { fetchImpl = fetch, batchSize = WIKIDATA_BATCH } = {}) {
  const labels = {};
  for (const batch of chunk(ids, batchSize)) {
    const url = `${API_URL}?action=wbgetentities&ids=${batch.map(encodeURIComponent).join('|')}&props=labels&languages=en&format=json`;
    const res = await fetchImpl(url, { headers: { 'User-Agent': 'SnowSeer-update-resorts' } });
    const fail = () => new Error(`Wikidata request failed: HTTP ${res.status}`);
    if (!res.ok) throw fail();
    let body;
    try {
      body = await res.json();
    } catch {
      throw fail();
    }
    const entities = body?.entities;
    if (!entities || typeof entities !== 'object') throw fail();
    for (const id of batch) {
      const value = entities[id]?.labels?.en?.value;
      labels[id] = typeof value === 'string' && value.trim() ? value : null;
    }
  }
  return labels;
}

/** The cached labels, `{}` when the file does not exist. Invalid JSON throws: a corrupt cache must fail loudly. */
export async function readLabelCache(path) {
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') return {};
    throw err;
  }
  return JSON.parse(text);
}

const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Writes the labels with sorted keys, 2-space indent and a trailing newline (deterministic diffs). */
export async function writeLabelCache(path, labels) {
  const sorted = Object.fromEntries(
    Object.keys(labels)
      .sort(byKey)
      .map((k) => [k, labels[k]]),
  );
  await writeFile(path, `${JSON.stringify(sorted, null, 2)}\n`);
}

/** The unique ids, sorted, that the cache has no entry for (a cached `null` counts as cached). */
export function idsToFetch(ids, cache) {
  return [...new Set(ids)].filter((id) => !(id in cache)).sort(byKey);
}

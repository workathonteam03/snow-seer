import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  WIKIDATA_BATCH,
  chunk,
  fetchWikidataLabels,
  idsToFetch,
  readLabelCache,
  writeLabelCache,
} from '../scripts/wikidataLabels.mjs';

/** A fake fetch answering wbgetentities with `labels[id]` (undefined: entity missing, null: no English label). */
function fakeWikidata(labels) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    const ids = new URL(url).searchParams.get('ids').split('|');
    const entities = {};
    for (const id of ids) {
      if (labels[id] === undefined) entities[id] = { id, missing: '' };
      else entities[id] = { id, labels: labels[id] === null ? {} : { en: { language: 'en', value: labels[id] } } };
    }
    return new Response(JSON.stringify({ entities }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { fetchImpl, calls };
}

describe('wikidataLabels', () => {
  it('chunk splits into batches of 50 by default', () => {
    expect(WIKIDATA_BATCH).toBe(50);
    const ids = Array.from({ length: 120 }, (_, i) => `Q${i}`);
    expect(chunk(ids).map((c) => c.length)).toEqual([50, 50, 20]);
    expect(chunk([])).toEqual([]);
  });

  it('batches 50 ids per request', async () => {
    const ids = Array.from({ length: 120 }, (_, i) => `Q${i + 1}`);
    const { fetchImpl, calls } = fakeWikidata(Object.fromEntries(ids.map((id) => [id, `Label ${id}`])));
    const labels = await fetchWikidataLabels(ids, { fetchImpl });
    expect(calls).toHaveLength(3);
    const first = new URL(calls[0].url);
    expect(first.origin + first.pathname).toBe('https://www.wikidata.org/w/api.php');
    expect(first.searchParams.get('action')).toBe('wbgetentities');
    expect(first.searchParams.get('ids').split('|')).toEqual(ids.slice(0, 50));
    expect(first.searchParams.get('languages')).toBe('en');
    expect(first.searchParams.get('props')).toBe('labels');
    expect(first.searchParams.get('format')).toBe('json');
    expect(calls[0].init.headers['User-Agent']).toBe('SnowSeer-update-resorts');
    expect(Object.keys(labels)).toHaveLength(120);
    expect(labels.Q7).toBe('Label Q7');
  });

  it('maps a missing English label to null', async () => {
    const { fetchImpl } = fakeWikidata({ Q1: 'Dizin', Q2: null });
    expect(await fetchWikidataLabels(['Q1', 'Q2', 'Q3'], { fetchImpl })).toEqual({ Q1: 'Dizin', Q2: null, Q3: null });
  });

  it('makes no request for an empty id list', async () => {
    const { fetchImpl, calls } = fakeWikidata({});
    expect(await fetchWikidataLabels([], { fetchImpl })).toEqual({});
    expect(calls).toHaveLength(0);
  });

  it('throws on HTTP error', async () => {
    const fetchImpl = async () => new Response('busy', { status: 429 });
    await expect(fetchWikidataLabels(['Q1'], { fetchImpl })).rejects.toThrow('Wikidata request failed: HTTP 429');
  });

  it('throws on an unexpected JSON shape', async () => {
    const fetchImpl = async () => new Response(JSON.stringify({ error: 'x' }), { status: 200 });
    await expect(fetchWikidataLabels(['Q1'], { fetchImpl })).rejects.toThrow('Wikidata request failed: HTTP 200');
  });

  it('idsToFetch skips cached ids including null, dedupes and sorts', () => {
    expect(idsToFetch(['Q3', 'Q1', 'Q2', 'Q3', 'Q10'], { Q1: 'A', Q2: null })).toEqual(['Q10', 'Q3']);
  });

  it('writeLabelCache writes sorted keys and a trailing newline', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'wd-'));
    try {
      const file = join(tmp, 'labels.json');
      await writeLabelCache(file, { Q2: null, Q10: 'B', Q1: 'A' });
      expect(readFileSync(file, 'utf8')).toBe('{\n  "Q1": "A",\n  "Q10": "B",\n  "Q2": null\n}\n');
      expect(await readLabelCache(file)).toEqual({ Q1: 'A', Q10: 'B', Q2: null });
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('readLabelCache returns {} for a missing file and throws on invalid JSON', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'wd-'));
    try {
      expect(await readLabelCache(join(tmp, 'absent.json'))).toEqual({});
      const bad = join(tmp, 'bad.json');
      writeFileSync(bad, '{ not json');
      await expect(readLabelCache(bad)).rejects.toThrow();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

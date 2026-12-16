// Regenerates src/data/skiAreas.json and src/data/skiAreaProfiles.json from the same
// OpenSkiMap ski-area export, so their ids match.
//
//   npm run update-resorts                               download and regenerate
//   node scripts/update-resorts.mjs --input f            use a local ski_areas.geojson instead
//   node scripts/update-resorts.mjs --output f           write the areas somewhere else
//   node scripts/update-resorts.mjs --profiles-output f  write the profiles somewhere else
//   node scripts/update-resorts.mjs --no-wikidata        use only the cached Wikidata labels (no request)
//   node scripts/update-resorts.mjs --wikidata-cache f   read/write the label cache somewhere else
//   node scripts/update-resorts.mjs --websites-only      only add `website` to the existing areas file (--output);
//                                                        no names, labels or profiles
//
// Names get an English / Latin-script display (src/lib/englishName.js, rules a→e); a converted name
// keeps its original as `originalName`. Wikidata labels for Japanese, Korean and Arabic-script names
// are cached in scripts/wikidata-labels.json, which is committed so offline runs give the same names.
//
// The profiles file is loaded lazily by the detail step; it must stay within PROFILES_BUDGET_BYTES.
//
// Behind an HTTP proxy, Node's fetch ignores it unless NODE_USE_ENV_PROXY=1 is set.
// Data © OpenStreetMap contributors (ODbL), processed by OpenSkiMap.
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { pinyin } from 'pinyin-pro';
import { englishName, formatCoverage, nameCoverage, needsWikidataLabel } from '../src/lib/englishName.js';
import { mergeWebsites, transformSkiAreaProfiles, transformSkiAreas } from '../src/lib/skiAreas.js';
import { fetchWikidataLabels, idsToFetch, readLabelCache, writeLabelCache } from './wikidataLabels.mjs';

const SOURCE_URL = 'https://tiles.openskimap.org/geojson/ski_areas.geojson';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_OUTPUT = join(ROOT, 'src', 'data', 'skiAreas.json');
const DEFAULT_PROFILES_OUTPUT = join(ROOT, 'src', 'data', 'skiAreaProfiles.json');
const DEFAULT_WIKIDATA_CACHE = join(ROOT, 'scripts', 'wikidata-labels.json');
const PROFILES_BUDGET_BYTES = 1_200_000;
const WIKIDATA_ID = /^Q\d+$/;

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
}

/** The country code of the first place that has one (as `toSkiArea` reads it). */
function countryOfFeature(props) {
  const places = Array.isArray(props?.places) ? props.places : [];
  return places.find((p) => typeof p?.iso3166_1Alpha2 === 'string' && p.iso3166_1Alpha2)?.iso3166_1Alpha2;
}

/** Wikidata ids of the features whose name could only be named by a Wikidata label. */
function wikidataIdsNeeded(geojson) {
  const ids = new Set();
  for (const feature of Array.isArray(geojson?.features) ? geojson.features : []) {
    const props = feature?.properties;
    const id = props?.wikidataID;
    if (typeof id !== 'string' || !WIKIDATA_ID.test(id) || typeof props.name !== 'string') continue;
    if (needsWikidataLabel(props.name.trim(), countryOfFeature(props))) ids.add(id);
  }
  return [...ids];
}

/** The cached labels, plus fresh ones for uncached ids unless `offline`; writes the cache when it grew. */
async function loadLabels(ids, cachePath, offline) {
  const labels = await readLabelCache(cachePath);
  let fetched = 0;
  if (!offline) {
    const missing = idsToFetch(ids, labels);
    if (missing.length > 0) {
      try {
        const fresh = await fetchWikidataLabels(missing);
        Object.assign(labels, fresh);
        fetched = Object.keys(fresh).length;
        await writeLabelCache(cachePath, labels);
      } catch (err) {
        console.error(`Wikidata lookup failed (${err?.message ?? err}); continuing with cached labels`);
      }
    }
  }
  return { labels, fetched };
}

async function sizeOf(file) {
  try {
    return (await stat(file)).size;
  } catch {
    return null;
  }
}

function sizeNote(bytes, previous) {
  if (previous === null) return `${bytes} bytes, no previous file`;
  const delta = bytes - previous;
  return `${bytes} bytes, ${delta > 0 ? '+' : delta < 0 ? '-' : '±'}${Math.abs(delta)} vs previous`;
}

/** The existing areas file that `--websites-only` adds to. */
async function readBaseAreas(file) {
  try {
    const areas = JSON.parse(await readFile(file, 'utf8'));
    if (Array.isArray(areas)) return areas;
  } catch (err) {
    if (err.code !== 'ENOENT' && !(err instanceof SyntaxError)) throw err;
  }
  throw new Error(`--websites-only needs an existing ski areas file at ${file}`);
}

async function writeWebsites(base, geojson, output) {
  const merged = mergeWebsites(base, geojson);
  const text = `${JSON.stringify(merged.areas)}\n`;
  const previousBytes = await sizeOf(output);
  await writeFile(output, text);
  console.log(
    `Added websites to ${merged.withWebsite} of ${merged.areas.length} ski areas (${merged.unmatched} not found upstream) (${sizeNote(Buffer.byteLength(text), previousBytes)}) to ${output}`,
  );
}

async function main() {
  const { values } = parseArgs({
    options: {
      input: { type: 'string' },
      output: { type: 'string' },
      'profiles-output': { type: 'string' },
      'no-wikidata': { type: 'boolean' },
      'wikidata-cache': { type: 'string' },
      'websites-only': { type: 'boolean' },
    },
  });
  const wikidataCache = resolve(values['wikidata-cache'] ?? DEFAULT_WIKIDATA_CACHE);
  const output = resolve(values.output ?? DEFAULT_OUTPUT);
  const profilesOutput = resolve(values['profiles-output'] ?? DEFAULT_PROFILES_OUTPUT);

  // Read first: a refusal must not cost the download.
  const base = values['websites-only'] ? await readBaseAreas(output) : null;

  let input = values.input && resolve(values.input);
  let tmp;
  if (!input) {
    tmp = await mkdtemp(join(tmpdir(), 'openskimap-'));
    input = join(tmp, 'ski_areas.geojson');
    console.log(`Downloading ${SOURCE_URL} …`);
    await download(SOURCE_URL, input);
  }

  try {
    const geojson = JSON.parse(await readFile(input, 'utf8'));
    if (base) {
      await writeWebsites(base, geojson, output);
      return;
    }
    const neededIds = wikidataIdsNeeded(geojson);
    const { labels, fetched } = await loadLabels(neededIds, wikidataCache, values['no-wikidata'] === true);
    const toPinyin = (han) => pinyin(han, { toneType: 'none', type: 'array' });
    const nameOf = (name, country, props) =>
      englishName(name, country, { toPinyin, wikidataLabel: labels[props.wikidataID] ?? null });
    const areas = transformSkiAreas(geojson, { nameOf });
    const text = `${JSON.stringify(areas)}\n`;
    const profiles = transformSkiAreaProfiles(geojson);
    const profilesText = `${JSON.stringify(profiles)}\n`;
    const profilesBytes = Buffer.byteLength(profilesText);
    if (profilesBytes > PROFILES_BUDGET_BYTES) {
      throw new Error(`skiAreaProfiles.json is ${profilesBytes} bytes, over the 1.2 MB budget`);
    }
    const previousBytes = await sizeOf(output);
    const previousProfilesBytes = await sizeOf(profilesOutput);
    await writeFile(output, text);
    console.log(`Wrote ${areas.length} ski areas (${sizeNote(Buffer.byteLength(text), previousBytes)}) to ${output}`);
    await writeFile(profilesOutput, profilesText);
    console.log(
      `Wrote ${Object.keys(profiles).length} ski-area profiles (${sizeNote(profilesBytes, previousProfilesBytes)}) to ${profilesOutput}`,
    );
    console.log(formatCoverage(nameCoverage(areas)));
    const found = neededIds.filter((id) => typeof labels[id] === 'string').length;
    console.log(`Wikidata: ${neededIds.length} ids needed, ${found} labels found (${fetched} fetched now)`);
  } finally {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exitCode = 1;
});

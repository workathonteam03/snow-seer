// Regenerates src/data/skiAreas.json and src/data/skiAreaProfiles.json from the same
// OpenSkiMap ski-area export, so their ids match.
//
//   npm run update-resorts                               download and regenerate
//   node scripts/update-resorts.mjs --input f            use a local ski_areas.geojson instead
//   node scripts/update-resorts.mjs --output f           write the areas somewhere else
//   node scripts/update-resorts.mjs --profiles-output f  write the profiles somewhere else
//
// The profiles file is loaded lazily by the detail step; it must stay within PROFILES_BUDGET_BYTES.
//
// Behind an HTTP proxy, Node's fetch ignores it unless NODE_USE_ENV_PROXY=1 is set.
// Data © OpenStreetMap contributors (ODbL), processed by OpenSkiMap.
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { transformSkiAreaProfiles, transformSkiAreas } from '../src/lib/skiAreas.js';

const SOURCE_URL = 'https://tiles.openskimap.org/geojson/ski_areas.geojson';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_OUTPUT = join(ROOT, 'src', 'data', 'skiAreas.json');
const DEFAULT_PROFILES_OUTPUT = join(ROOT, 'src', 'data', 'skiAreaProfiles.json');
const PROFILES_BUDGET_BYTES = 1_200_000;

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
}

async function main() {
  const { values } = parseArgs({
    options: { input: { type: 'string' }, output: { type: 'string' }, 'profiles-output': { type: 'string' } },
  });
  const output = resolve(values.output ?? DEFAULT_OUTPUT);
  const profilesOutput = resolve(values['profiles-output'] ?? DEFAULT_PROFILES_OUTPUT);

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
    const areas = transformSkiAreas(geojson);
    const text = `${JSON.stringify(areas)}\n`;
    const profiles = transformSkiAreaProfiles(geojson);
    const profilesText = `${JSON.stringify(profiles)}\n`;
    const profilesBytes = Buffer.byteLength(profilesText);
    if (profilesBytes > PROFILES_BUDGET_BYTES) {
      throw new Error(`skiAreaProfiles.json is ${profilesBytes} bytes, over the 1.2 MB budget`);
    }
    await writeFile(output, text);
    console.log(`Wrote ${areas.length} ski areas (${Buffer.byteLength(text)} bytes) to ${output}`);
    await writeFile(profilesOutput, profilesText);
    console.log(`Wrote ${Object.keys(profiles).length} ski-area profiles (${profilesBytes} bytes) to ${profilesOutput}`);
  } finally {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exitCode = 1;
});

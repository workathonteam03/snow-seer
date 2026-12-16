// Regenerates src/data/skiAreas.json from the OpenSkiMap ski-area export.
//
//   npm run update-resorts                      download and regenerate
//   node scripts/update-resorts.mjs --input f   use a local ski_areas.geojson instead
//   node scripts/update-resorts.mjs --output f  write somewhere else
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
import { transformSkiAreas } from '../src/lib/skiAreas.js';

const SOURCE_URL = 'https://tiles.openskimap.org/geojson/ski_areas.geojson';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_OUTPUT = join(ROOT, 'src', 'data', 'skiAreas.json');

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
}

async function main() {
  const { values } = parseArgs({
    options: { input: { type: 'string' }, output: { type: 'string' } },
  });
  const output = resolve(values.output ?? DEFAULT_OUTPUT);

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
    await writeFile(output, text);
    console.log(`Wrote ${areas.length} ski areas (${Buffer.byteLength(text)} bytes) to ${output}`);
  } finally {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exitCode = 1;
});

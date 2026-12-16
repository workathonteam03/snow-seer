import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

describe('docs/specification.md', () => {
  const spec = read('docs/specification.md');

  it('describes Release 8 with user stories US11–US15', () => {
    expect(spec).toContain('Release 8: Three-step flow');
    for (const id of ['US11', 'US12', 'US13', 'US14', 'US15']) expect(spec).toContain(id);
  });

  it('no longer calls the app a Single Page Application', () => {
    expect(spec).not.toContain('Single Page Application');
  });
});

describe('README.md', () => {
  const readme = read('README.md');

  it('describes the hash routes and the profile file, not a single page', () => {
    expect(readme).not.toMatch(/single-page/i);
    expect(readme).toContain('#/resorts');
    expect(readme).toContain('skiAreaProfiles.json');
  });

  it('keeps CRLF line endings (a scripted edit that flattened them fails here)', () => {
    expect(readme).toContain('\r\n');
    expect(readme).not.toMatch(/[^\r]\n/);
  });
});

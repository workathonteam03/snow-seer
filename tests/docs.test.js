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

  it('describes Release 9 with user stories US16 and US17', () => {
    expect(spec).toContain('### Release 9: Footer, legal pages and release version (US16–US17)');
    for (const id of ['US16', 'US17']) expect(spec).toContain(`**${id} `);
    expect(spec.indexOf('Release 9')).toBeLessThan(spec.indexOf('### Later'));
  });

  it('describes Release 10 with the English resort names story US18, and numbers later stories from US19', () => {
    expect(spec).toContain('### Release 10: English resort names (US18)');
    expect(spec).toContain('**US18 English resort names.**');
    expect(spec).toContain('US19 or later');
    expect(spec).not.toContain('US18 or later');
    expect(spec.indexOf('Release 9')).toBeLessThan(spec.indexOf('Release 10'));
    expect(spec.indexOf('Release 10')).toBeLessThan(spec.indexOf('### Later'));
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

  it('documents releasing and the footer pages', () => {
    expect(readme).toContain('## Releasing');
    expect(readme).toContain('release:patch');
    expect(readme).toContain('## Footer and legal pages');
    for (const route of ['#/legal', '#/privacy', '#/changelog']) expect(readme).toContain(route);
    expect(readme).toContain('Weather data by Open-Meteo.com (CC BY 4.0)');
  });

  it('explains how English resort names are made in Data sources', () => {
    const section = readme.slice(readme.indexOf('## Data sources'));
    for (const text of ['Latin part', 'Cyrillic', 'Greek', 'pinyin', 'Wikidata', 'Japanese', 'Korean', 'not a translation', '--no-wikidata', 'originalName', 'Kept non-Latin by country']) {
      expect(section).toContain(text);
    }
  });

  it('keeps CRLF line endings (a scripted edit that flattened them fails here)', () => {
    expect(readme).toContain('\r\n');
    expect(readme).not.toMatch(/[^\r]\n/);
  });
});

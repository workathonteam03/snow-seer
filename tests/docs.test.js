import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readdirSync, statSync } from 'node:fs';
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

  it('says Release 9 releases are automated with release-please, not bumped by hand', () => {
    const start = spec.indexOf('### Release 9:');
    const section = spec.slice(start, spec.indexOf('### Release 10:', start));
    expect(section).toContain('release-please');
    expect(section).not.toContain('release:patch');
  });

  it('describes Release 10 with the English resort names story US18, and numbers later stories from US20', () => {
    expect(spec).toContain('### Release 10: English resort names (US18)');
    expect(spec).toContain('**US18 English resort names.**');
    expect(spec).toContain('US20 or later');
    expect(spec).not.toContain('US19 or later');
    expect(spec).not.toContain('US18 or later');
    expect(spec.indexOf('Release 9')).toBeLessThan(spec.indexOf('Release 10'));
    expect(spec.indexOf('Release 10')).toBeLessThan(spec.indexOf('### Later'));
  });

  it('Release 5 is replaced by the score hint (US19)', () => {
    expect(spec).toContain('replaced by the score hint (US19)');
    expect(spec).toContain('**US19 Score hint.**');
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
    expect(readme).toContain('## Footer and legal pages');
    for (const route of ['#/legal', '#/privacy', '#/changelog']) expect(readme).toContain(route);
    expect(readme).toContain('Weather data by Open-Meteo.com (CC BY 4.0)');
  });

  it('documents the automated release-please flow instead of manual version bumps', () => {
    for (const text of [
      'release-please',
      'Squash and merge',
      'feat:',
      'fix:',
      'BREAKING CHANGE',
      'chore(main): release',
      'Read and write',
      'Allow GitHub Actions to create and approve pull requests',
      'Pull request title',
      'v1.2.0',
      '.github/workflows/release-please.yml',
      '.github/workflows/pr-title.yml',
    ]) {
      expect(readme).toContain(text);
    }
    expect(readme).not.toContain('release:patch');
    expect(readme).not.toContain('npm version');
  });

  it('explains how English resort names are made in Data sources', () => {
    const section = readme.slice(readme.indexOf('## Data sources'));
    for (const text of [
      'Latin part',
      'Cyrillic',
      'Greek',
      'pinyin',
      'Wikidata',
      'Japanese',
      'Korean',
      'not a translation',
      '--no-wikidata',
      'originalName',
      'Kept non-Latin by country',
    ]) {
      expect(section).toContain(text);
    }
  });

  it('documents the "Why this score?" hint instead of Ask SnowSure', () => {
    expect(readme).toContain('## Why this score?');
    expect(readme).toContain('No AI');
    expect(readme).not.toContain('VITE_SNOWSURE_API_KEY');
  });

  it('keeps CRLF line endings (a scripted edit that flattened them fails here)', () => {
    expect(readme).toContain('\r\n');
    expect(readme).not.toMatch(/[^\r]\n/);
  });
});

describe('removed features', () => {
  // Built from parts, so this file never matches its own pattern (it is also skipped by name).
  const removed = new RegExp('snow' + 'sure', 'i');
  const self = 'tests/docs.test.js';

  const walk = (dir) =>
    readdirSync(join(root, dir)).flatMap((name) => {
      const path = `${dir}/${name}`;
      return statSync(join(root, path)).isDirectory() ? walk(path) : [path];
    });

  it('leaves nothing of the old AI service outside the history (CHANGELOG, spec)', () => {
    const files = [...walk('src'), ...walk('tests'), 'index.html', 'README.md', 'package.json'].filter(
      (path) => path !== self,
    );
    const hits = files.filter((path) => !/\.(png|jpe?g|gif|webp|ico)$/i.test(path) && removed.test(read(path)));
    expect(hits).toEqual([]);
  });
});

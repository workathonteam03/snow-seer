import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const FILES = [
  '.github/workflows/release-please.yml',
  '.github/workflows/pr-title.yml',
  'release-please-config.json',
  '.release-please-manifest.json',
];

describe('release-please-config.json', () => {
  const config = JSON.parse(read('release-please-config.json'));
  const sectionOf = (type) => config['changelog-sections'].find((s) => s.type === type);

  it('releases the root package as a node package tagged vX.Y.Z', () => {
    expect(config.packages['.']).toEqual({
      'release-type': 'node',
      'package-name': 'snow-seer',
      'changelog-path': 'CHANGELOG.md',
      'include-component-in-tag': false,
      'include-v-in-tag': true,
    });
    expect(config['bump-minor-pre-major']).toBe(false);
    expect(config.$schema).toMatch(/^https:\/\//);
  });

  it('maps visible types to the Keep-a-Changelog words', () => {
    expect(sectionOf('feat')).toEqual({ type: 'feat', section: 'Added' });
    expect(sectionOf('fix')).toEqual({ type: 'fix', section: 'Fixed' });
    expect(sectionOf('perf')).toEqual({ type: 'perf', section: 'Changed' });
    expect(sectionOf('revert')).toEqual({ type: 'revert', section: 'Changed' });
  });

  it('hides housekeeping types', () => {
    for (const type of ['refactor', 'docs', 'test', 'build', 'ci', 'chore']) {
      expect(sectionOf(type)?.hidden, type).toBe(true);
    }
  });
});

describe('.release-please-manifest.json', () => {
  it('holds the version of package.json', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(JSON.parse(read('.release-please-manifest.json'))).toEqual({ '.': pkg.version });
  });
});

describe('.github/workflows/release-please.yml', () => {
  const yml = read('.github/workflows/release-please.yml');

  it('runs release-please on pushes to main with write permissions', () => {
    expect(yml).toContain('googleapis/release-please-action@v4');
    expect(yml).toContain('config-file: release-please-config.json');
    expect(yml).toContain('manifest-file: .release-please-manifest.json');
    expect(yml).toContain('contents: write');
    expect(yml).toContain('pull-requests: write');
    expect(yml).toMatch(/on:\s*\n\s+push:\s*\n\s+branches:\s*\n\s+- main\s*\n/);
  });
});

describe('.github/workflows/pr-title.yml', () => {
  const yml = read('.github/workflows/pr-title.yml');

  it('lints PR titles on pull_request_target', () => {
    expect(yml).toContain('pull_request_target');
    expect(yml).toMatch(/types:\s*\[opened, edited, synchronize, reopened\]/);
    expect(yml).toContain('amannn/action-semantic-pull-request@v5');
    expect(yml).toContain('GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}');
    expect(yml).toContain('pull-requests: read');
    expect(yml).toMatch(/requireScope: false/);
  });

  it('allows every Conventional Commits type the config knows', () => {
    for (const type of ['feat', 'fix', 'perf', 'refactor', 'docs', 'test', 'build', 'ci', 'chore', 'revert']) {
      expect(yml, type).toMatch(new RegExp(`^\\s+${type}\\s*$`, 'm'));
    }
  });

  it('runs no project code', () => {
    expect(yml).not.toContain('actions/checkout');
    expect(yml).not.toContain('npm ');
  });
});

describe('release files', () => {
  it.each(FILES)('%s uses LF line endings and ends with a newline', (path) => {
    const text = read(path);
    expect(text).not.toContain('\r');
    expect(text.endsWith('\n')).toBe(true);
  });
});

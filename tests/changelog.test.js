import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { releaseHeadingRe, hasReleaseSection, prepareChangelog } from '../src/lib/changelog.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');

describe('CHANGELOG.md (release gate)', () => {
  it('has a section for the package.json version', () => {
    expect(
      hasReleaseSection(changelog, pkg.version),
      `CHANGELOG.md has no "## [x.y.z] - YYYY-MM-DD" section for package.json version ${pkg.version}`,
    ).toBe(true);
  });

  it('1.2.0 adds the score hint and removes the old AI card, [Unreleased] empty above it', () => {
    const lines = changelog.split(/\r?\n/);
    const unreleased = lines.indexOf('## [Unreleased]');
    const release = lines.indexOf('## [1.2.0] - 2026-12-16');
    expect(release).toBeGreaterThan(unreleased);
    expect(lines.slice(unreleased + 1, release).every((line) => line.trim() === '')).toBe(true);
    const section = lines.slice(release, lines.indexOf('## [1.1.0] - 2026-12-16')).join('\n');
    expect(section).toMatch(/### Added\n\n- "Why this score\?" hint/);
    expect(section).toContain('### Removed');
    // The removed service name is built from parts: tests/docs.test.js bans it as a literal outside the history.
    expect(section).toContain('"Ask ' + 'Snow' + 'Sure"');
  });

  it('1.1.0 adds the English resort names', () => {
    const lines = changelog.split(/\r?\n/);
    const release = lines.indexOf('## [1.1.0] - 2026-12-16');
    expect(release).toBeGreaterThan(0);
    const section = lines.slice(release, lines.indexOf('## [1.0.0] - 2026-12-16')).join('\n');
    expect(section).toMatch(/### Added\n\n- English resort names/);
    expect(section).toContain('### Changed');
  });

  it('starts with the Changelog title and lists [Unreleased] as the first release heading', () => {
    expect(changelog.split(/\r?\n/)[0]).toBe('# Changelog');
    const first = changelog.split(/\r?\n/).find((line) => line.startsWith('## '));
    expect(first).toBe('## [Unreleased]');
  });
});

describe('package.json release scripts', () => {
  it.each(['patch', 'minor', 'major'])('release:%s runs npm version %s', (level) => {
    expect(pkg.scripts[`release:${level}`]).toBe(`npm version ${level}`);
  });
});

describe('hasReleaseSection', () => {
  const md = '# Changelog\n\n## [Unreleased]\n\n## [1.0.0] - 2026-12-16\n\n### Added\n\n- x\n';

  it('finds a dated release heading', () => {
    expect(hasReleaseSection(md, '1.0.0')).toBe(true);
    expect(hasReleaseSection(md.replace(/\n/g, '\r\n'), '1.0.0')).toBe(true);
  });

  it('is false for another version, an undated heading and a non-heading mention', () => {
    expect(hasReleaseSection(md, '1.0.1')).toBe(false);
    expect(hasReleaseSection('## [1.0.0]\n', '1.0.0')).toBe(false);
    expect(hasReleaseSection('### [1.0.0] - 2026-12-16\n', '1.0.0')).toBe(false);
    expect(hasReleaseSection('See ## [1.0.0] - 2026-12-16\n', '1.0.0')).toBe(false);
  });

  it('escapes the dots in the version', () => {
    expect(hasReleaseSection('## [1x0x0] - 2026-12-16\n', '1.0.0')).toBe(false);
    expect(releaseHeadingRe('1.0.0').test('## [1.0.0] - 2026-12-16')).toBe(true);
  });
});

describe('prepareChangelog', () => {
  it('drops the title and demotes every heading by one level', () => {
    const out = prepareChangelog('# Changelog\n\nIntro.\n\n## [1.0.0] - 2026-12-16\n\n### Added\n\n- x\n');
    expect(out).not.toMatch(/^# /m);
    expect(out).toContain('Intro.');
    expect(out).toMatch(/^### \[1\.0\.0\] - 2026-12-16$/m);
    expect(out).toMatch(/^#### Added$/m);
    expect(out).not.toMatch(/^## /m);
  });

  it('handles CRLF input', () => {
    const out = prepareChangelog('# Changelog\r\n\r\n## [Unreleased]\r\n\r\n### Added\r\n');
    expect(out).not.toContain('\r');
    expect(out).not.toMatch(/^# Changelog/m);
    expect(out).toMatch(/^### \[Unreleased\]$/m);
    expect(out).toMatch(/^#### Added$/m);
  });

  it('leaves a heading-like line inside a fenced code block alone', () => {
    const out = prepareChangelog('# Changelog\n\n```\n## not a heading\n```\n');
    expect(out).toContain('\n## not a heading\n');
  });
});

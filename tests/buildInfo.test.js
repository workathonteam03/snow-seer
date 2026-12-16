import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBuildInfo, viteDefines } from '../scripts/buildInfo.mjs';
import { BUILD_INFO, formatVersion } from '../src/lib/buildInfo.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const deps = (over = {}) => ({
  readPackageJson: () => ({ version: '1.2.3' }),
  runGit: () => 'abc1234\n',
  now: () => new Date('2026-12-16T10:00:00Z'),
  ...over,
});

describe('resolveBuildInfo', () => {
  it('reads version, trimmed commit and UTC build date', () => {
    expect(resolveBuildInfo(deps())).toEqual({ version: '1.2.3', commit: 'abc1234', date: '2026-12-16' });
  });

  it('falls back to dev when git throws', () => {
    const runGit = () => {
      throw new Error('not a git repository');
    };
    expect(resolveBuildInfo(deps({ runGit })).commit).toBe('dev');
  });

  it.each(['', '   \n', 'fatal: not a git repository', 'ABC1234', 'abc', `${'a'.repeat(41)}`])(
    'falls back to dev for git output %j',
    (output) => {
      expect(resolveBuildInfo(deps({ runGit: () => output })).commit).toBe('dev');
    },
  );

  it('falls back to dev when git gives no string', () => {
    expect(resolveBuildInfo(deps({ runGit: () => undefined })).commit).toBe('dev');
  });

  it('takes the UTC date, not the local one', () => {
    expect(resolveBuildInfo(deps({ now: () => new Date('2026-12-16T23:30:00-05:00') })).date).toBe('2026-12-17');
  });
});

describe('viteDefines', () => {
  it('JSON-stringifies all three values', () => {
    expect(viteDefines({ version: '1.0.0', commit: 'dev', date: '2026-12-16' })).toEqual({
      __APP_VERSION__: '"1.0.0"',
      __APP_COMMIT__: '"dev"',
      __BUILD_DATE__: '"2026-12-16"',
    });
  });
});

describe('formatVersion', () => {
  it('joins version, commit and date with a middle dot', () => {
    expect(formatVersion({ version: '1.0.0', commit: 'abc1234', date: '2026-12-16' })).toBe(
      'v1.0.0 \u00B7 abc1234 \u00B7 2026-12-16',
    );
  });

  it('drops an empty date', () => {
    expect(formatVersion({ version: '1.0.0', commit: 'dev', date: '' })).toBe('v1.0.0 \u00B7 dev');
  });

  it('shows dev for a missing commit', () => {
    expect(formatVersion({ version: '1.0.0', date: '2026-12-16' })).toBe('v1.0.0 \u00B7 dev \u00B7 2026-12-16');
    expect(formatVersion({ version: '1.0.0', commit: '', date: '' })).toBe('v1.0.0 \u00B7 dev');
  });
});

describe('BUILD_INFO', () => {
  it('is frozen and carries the package version through the config define', () => {
    expect(Object.isFrozen(BUILD_INFO)).toBe(true);
    expect(BUILD_INFO.version).toBe(pkg.version);
    expect(BUILD_INFO.commit).toMatch(/^(dev|[0-9a-f]{4,40})$/);
    expect(BUILD_INFO.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

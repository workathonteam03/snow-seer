// CHANGELOG.md helpers, used by the What's new page and the release gate test. Pure: no DOM.
// Release headings come in two forms: the hand-written Keep a Changelog one (`## [1.0.0] - 2026-12-16`,
// up to 1.2.0) and the one release-please writes (`## [1.3.0](https://…/compare/v1.2.0...v1.3.0) (2026-12-20)`).

const escapeRe = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Matches the dated release heading of `version` in either form: `## [1.0.0] - 2026-12-16` or
 * release-please's linked `## [1.3.0](https://…) (2026-12-20)`. A heading without a date does not match.
 */
export function releaseHeadingRe(version) {
  const date = '\\d{4}-\\d{2}-\\d{2}';
  return new RegExp(`^## \\[${escapeRe(version)}\\](?: - ${date}|\\([^\\s)]+\\) \\(${date}\\))\\s*$`, 'm');
}

export function hasReleaseSection(markdown, version) {
  return releaseHeadingRe(version).test(String(markdown).replace(/\r\n/g, '\n'));
}

/**
 * Markdown for the What's new page: line endings normalised, the top `# ` title dropped and every
 * heading demoted by one level (`##` → `###`), so the page's own h2 stays the top heading.
 * Lines inside fenced code blocks are left alone.
 */
export function prepareChangelog(markdown) {
  const lines = String(markdown).replace(/\r\n/g, '\n').split('\n');
  const titleAt = lines.findIndex((line) => line.trim() !== '');
  if (titleAt !== -1 && /^# /.test(lines[titleAt])) lines.splice(titleAt, 1);
  let fenced = false;
  return lines
    .map((line) => {
      if (/^(```|~~~)/.test(line)) fenced = !fenced;
      if (fenced || !/^#{1,5} /.test(line)) return line;
      return `#${line}`;
    })
    .join('\n')
    .replace(/^\n+/, '');
}

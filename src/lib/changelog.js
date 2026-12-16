// CHANGELOG.md helpers (Keep a Changelog format), used by the What's new page and the release gate
// test. Pure: no DOM.

const escapeRe = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches the dated release heading of `version`: `## [1.0.0] - 2026-12-16`. */
export function releaseHeadingRe(version) {
  return new RegExp(`^## \\[${escapeRe(version)}\\] - \\d{4}-\\d{2}-\\d{2}\\s*$`, 'm');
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

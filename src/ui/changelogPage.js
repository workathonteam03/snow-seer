import changelogMd from '../../CHANGELOG.md?raw';
import { h } from './dom.js';
import { mountMarkdown } from './markdown.js';
import { prepareChangelog } from '../lib/changelog.js';

const runningText = ({ version, commit, date }) => {
  const details = [commit || 'dev', date ? `built ${date}` : null].filter(Boolean).join(', ');
  return `You are running v${version} (${details}).`;
};

/**
 * Fills `#changelog-content` with the bundled CHANGELOG.md (headings demoted below the page h2),
 * states the running version and marks its release heading. Renders only into an empty container.
 */
export function renderChangelogPage(el, { markdown = changelogMd, build }) {
  if (el.childElementCount > 0) return;
  const notes = h('div', { className: 'prose-lite' });
  mountMarkdown(notes, prepareChangelog(markdown));
  // `[1.0.0] - 2026-12-16` (dated heading) or `1.3.0 (2026-12-20)` (release-please's linked heading
  // renders without brackets): a bare version must be followed by a space or the end.
  const version = String(build.version).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const title = new RegExp(`^(?:\\[${version}\\]|${version}(?:\\s|$))`);
  const current = [...notes.querySelectorAll('h3')].find((heading) => title.test(heading.textContent.trim()));
  if (current) {
    current.id = `release-${build.version}`;
    current.setAttribute('aria-current', 'true');
  }
  el.append(
    h('p', { className: 'font-semibold' }, runningText(build)),
    current ? null : h('p', {}, `No notes for v${build.version} yet.`),
    notes,
  );
}

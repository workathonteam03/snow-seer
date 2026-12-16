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
  const prefix = `[${build.version}]`;
  const current = [...notes.querySelectorAll('h3')].find((heading) => heading.textContent.trim().startsWith(prefix));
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

import { h } from './dom.js';
import { buildScoreHint, HINT_TITLE } from '../lib/scoreHint.js';

const WAITING = 'The hint appears once the forecast has loaded.';

function section(testid, title, items) {
  if (items.length === 0) return null;
  return h(
    'div',
    { 'data-testid': testid, className: 'mt-3' },
    h('h3', { className: 'text-sm font-semibold' }, title),
    h(
      'ul',
      { className: 'mt-1 list-disc space-y-1 pl-5 text-sm' },
      items.map((text) => h('li', {}, text)),
    ),
  );
}

/** "Why this score?" card for the selected resort: a local, rule-based hint (no network, no AI). */
export function renderScoreHint(container, state) {
  const row = state.rows?.find((r) => r.resort.id === state.selectedResortId);
  if (!row) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }
  const { resort } = row;
  const body = [];
  if (state.loading?.weather) {
    body.push(h('p', { className: 't-sm muted' }, WAITING));
  } else {
    const profile =
      state.profile?.resortId === resort.id && state.profile.status === 'ready' ? state.profile.data : null;
    const hint = buildScoreHint({
      resort,
      profile,
      conditions: row.conditions,
      decision: row.decision,
      level: state.level,
      road: row.road,
    });
    body.push(
      h('p', { 'data-testid': 'hint-verdict', className: 'font-semibold' }, hint.verdict.text),
      section(
        'hint-safety',
        'Safety first',
        hint.safety.map((a) => a.text),
      ),
      section(
        'hint-factors',
        'What moved the score',
        hint.factors.map((f) => f.text),
      ),
      section(
        'hint-holdback',
        'What holds it back',
        hint.holdBack.map((x) => x.text),
      ),
      section('hint-context', 'About the resort', hint.context),
      h('p', { 'data-testid': 'hint-closing', className: 'mt-3 text-sm' }, hint.closing),
      h('p', { 'data-testid': 'hint-note', className: 'mt-2 t-xs muted' }, hint.note),
    );
  }

  container.hidden = false;
  container.replaceChildren(
    h(
      'div',
      { className: 'card' },
      h('h2', { id: 'score-hint-title', className: 'card-title mb-2' }, HINT_TITLE),
      h('p', { 'data-testid': 'hint-resort', className: 'mb-2 t-sm muted' }, resort.name),
      body,
    ),
  );
}

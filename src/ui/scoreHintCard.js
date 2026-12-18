import { h } from './dom.js';
import { icon } from './icons.js';
import { buildScoreHint, HINT_TITLE } from '../lib/scoreHint.js';

const WAITING = 'The hint appears once the forecast has loaded.';

// The icon and ink tone of each section's points. Complete literal class names.
const POINT_ICON = {
  safety: ['alertTriangle', 'text-maybe-ink'],
  factors: ['checkCircle', 'text-go-ink'],
  holdback: ['info', 'text-ink-muted'],
  context: ['mountain', 'text-ink-muted'],
};

function section(kind, title, items) {
  if (items.length === 0) return null;
  const [name, tone] = POINT_ICON[kind];
  return h(
    'div',
    { 'data-testid': `hint-${kind}` },
    h('h3', { className: 't-sm font-semibold' }, title),
    h(
      'ul',
      { className: 'hint-card__points' },
      items.map((text) =>
        h('li', {}, icon(name, { className: `mt-0.5 h-4 w-4 shrink-0 ${tone}` }), h('span', {}, text)),
      ),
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
  let hint = null;
  const body = [];
  if (state.loading?.weather) {
    body.push(h('p', { className: 'muted' }, WAITING));
  } else {
    const profile =
      state.profile?.resortId === resort.id && state.profile.status === 'ready' ? state.profile.data : null;
    hint = buildScoreHint({
      resort,
      profile,
      conditions: row.conditions,
      decision: row.decision,
      level: state.level,
      road: row.road,
    });
    body.push(
      h('p', { 'data-testid': 'hint-verdict', className: 'hint-card__lead' }, hint.verdict.text),
      section(
        'safety',
        'Safety first',
        hint.safety.map((a) => a.text),
      ),
      section(
        'factors',
        'What moved the score',
        hint.factors.map((f) => f.text),
      ),
      section(
        'holdback',
        'What holds it back',
        hint.holdBack.map((x) => x.text),
      ),
      section('context', 'About the resort', hint.context),
      h('p', { 'data-testid': 'hint-closing' }, hint.closing),
    );
  }

  container.hidden = false;
  container.replaceChildren(
    h(
      'div',
      { className: 'card hint-card' },
      h(
        'div',
        { className: 'hint-card__head' },
        h(
          'div',
          { className: 'hint-card__bar' },
          h(
            'h2',
            { id: 'score-hint-title', className: 'card-title hint-card__title' },
            icon('sparkles', { className: 'h-5 w-5 shrink-0 text-accent-ink' }),
            HINT_TITLE,
          ),
          h('span', { className: 'chip' }, 'Rule-based'),
        ),
        h('p', { 'data-testid': 'hint-resort', className: 't-xs muted' }, resort.name),
        hint ? h('p', { 'data-testid': 'hint-note', className: 't-xs muted' }, hint.note) : null,
      ),
      h('div', { className: 'hint-card__body t-sm' }, body),
    ),
  );
}

import { h, fmtMetres } from './dom.js';
import { svgEl } from './icons.js';
import { describeResort } from '../lib/resortProfile.js';

const ATTRIBUTION = 'Profile data: OpenStreetMap contributors via OpenSkiMap (ODbL).';

// The ridge of the elevation sketch: a fixed decorative outline (not the real terrain) in a 320 x 96 box whose
// base line is at y = 78. The labels give the real numbers; the summit label sits at 40 % of the width.
const RIDGE =
  'M0 78 L22 70 L48 54 L74 44 L100 30 L128 20 L146 32 L164 40 L182 33 L200 26 L224 38 L252 54 L282 66 L304 74 L320 78';

function factList(facts) {
  if (facts.length === 0) return null;
  return h(
    'dl',
    { className: 'resort-profile__facts t-sm' },
    facts.flatMap(({ label, value }) => [h('dt', { className: 'muted' }, label), h('dd', { className: 'num' }, value)]),
  );
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * The elevation sketch: a ridge outline with the summit and base heights. Only for a ready profile that knows both
 * heights and where the summit is above the base; null otherwise.
 */
function elevationSketch(profile) {
  const min = profile.status === 'ready' ? profile.data?.minElevationM : undefined;
  const max = profile.status === 'ready' ? profile.data?.maxElevationM : undefined;
  if (!isNum(min) || !isNum(max) || max <= min) return null;
  return h(
    'div',
    {
      className: 'resort-profile__sketch',
      role: 'img',
      'aria-label': `Elevation profile: the base lies at ${fmtMetres(min)} and the summit at ${fmtMetres(max)}`,
    },
    svgEl(
      'svg',
      {
        class: 'resort-profile__svg',
        viewBox: '0 0 320 96',
        preserveAspectRatio: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      svgEl('path', { class: 'resort-profile__fill', d: `${RIDGE} Z` }),
      svgEl('line', { class: 'resort-profile__base', x1: 0, y1: 78, x2: 320, y2: 78 }),
      svgEl('path', { class: 'resort-profile__edge', d: RIDGE }),
    ),
    h(
      'span',
      { className: 'resort-profile__label resort-profile__label--summit t-xs num', 'aria-hidden': 'true' },
      fmtMetres(max),
    ),
    h(
      'span',
      { className: 'resort-profile__label resort-profile__label--base t-xs num', 'aria-hidden': 'true' },
      fmtMetres(min),
    ),
  );
}

/** "About <resort>" card for the selected resort: loading, profile sentences + facts, or error + facts. */
export function renderResortProfile(container, state) {
  const row = state.rows?.find((r) => r.resort.id === state.selectedResortId);
  if (!row) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }
  const { resort } = row;
  const profile = state.profile?.resortId === resort.id ? state.profile : { status: 'loading', data: null };

  const intro = [h('h2', { id: 'profile-title', className: 'card-title' }, `About ${resort.name}`)];
  let facts = null;
  if (profile.status === 'ready') {
    const described = describeResort(resort, profile.data);
    intro.push(...described.sentences.map((s) => h('p', { className: 't-sm' }, s)));
    facts = factList(described.facts);
  } else if (profile.status === 'error') {
    intro.push(h('p', { className: 't-sm muted' }, 'Could not load the resort profile.'));
    facts = factList(describeResort(resort, null).facts);
  } else {
    intro.push(
      h(
        'p',
        { className: 't-sm muted' },
        h('span', { className: 'spinner mr-2', 'aria-hidden': 'true' }),
        'Loading resort profile…',
      ),
    );
  }

  container.hidden = false;
  container.replaceChildren(
    h(
      'div',
      { className: 'card resort-profile' },
      h('div', { className: 'resort-profile__intro' }, intro),
      elevationSketch(profile),
      facts,
      h('p', { className: 't-xs muted' }, ATTRIBUTION),
    ),
  );
}

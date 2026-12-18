// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderResortProfile } from '../src/ui/resortProfileCard.js';

const resort = { id: 'r1', name: 'Alpendorf', country: 'AT', distanceKm: 12.3, lifts: 3, source: 'openskimap' };

function stateWith(profile, { selected = 'r1', res = resort } = {}) {
  return { rows: [{ resort: res }], selectedResortId: selected, profile };
}

function render(state) {
  const container = document.createElement('section');
  container.append(document.createElement('p'));
  renderResortProfile(container, state);
  return container;
}

describe('renderResortProfile', () => {
  it('shows the loading text', () => {
    const c = render(stateWith({ resortId: 'r1', status: 'loading', data: null }));
    expect(c.hidden).toBe(false);
    expect(c.querySelector('#profile-title').textContent).toBe('About Alpendorf');
    expect(c.textContent).toContain('Loading resort profile…');
  });

  it('treats a profile for another resort as loading', () => {
    const c = render(stateWith({ resortId: 'other', status: 'ready', data: { minElevationM: 1, maxElevationM: 2 } }));
    expect(c.textContent).toContain('Loading resort profile…');
    expect(c.textContent).not.toContain('Between');
  });

  it('renders sentences and facts when ready', () => {
    const c = render(
      stateWith({
        resortId: 'r1',
        status: 'ready',
        data: { minElevationM: 1050, maxElevationM: 2300, lifts: { gondola: 1 } },
      }),
    );
    expect(c.querySelector('#profile-title').textContent).toBe('About Alpendorf');
    const ps = [...c.querySelectorAll('p')].map((p) => p.textContent);
    expect(ps).toContain('Between 1,050 m and 2,300 m (1,250 m vertical).');
    expect(ps).toContain('1 lift: 1 gondola.');
    const dts = [...c.querySelectorAll('dl dt')].map((n) => n.textContent);
    const dds = [...c.querySelectorAll('dl dd')].map((n) => n.textContent);
    expect(dts).toEqual(['Distance', 'Lifts']);
    expect(dds).toEqual(['12.3 km, straight line', '3']);
  });

  describe('elevation sketch', () => {
    const ready = (data) => stateWith({ resortId: 'r1', status: 'ready', data });

    it('draws the sketch for a ready profile with both elevations, labelled in whole metres', () => {
      const c = render(ready({ minElevationM: 1085, maxElevationM: 1580 }));
      const sketch = c.querySelector('.resort-profile__sketch[role="img"]');
      expect(sketch).not.toBeNull();
      expect(sketch.getAttribute('aria-label')).toBe(
        'Elevation profile: the base lies at 1,085 m and the summit at 1,580 m',
      );
      expect([...sketch.querySelectorAll('span')].map((s) => s.textContent)).toEqual(['1,580 m', '1,085 m']);
      const svg = sketch.querySelector('svg');
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('viewBox')).toBe('0 0 320 96');
      expect(svg.getAttribute('preserveAspectRatio')).toBe('none');
      expect(sketch.querySelectorAll('path')).toHaveLength(2);
      expect(sketch.querySelectorAll('p')).toHaveLength(0);
      // The sketch sits between the intro and the facts grid.
      expect(sketch.previousElementSibling.classList.contains('resort-profile__intro')).toBe(true);
      expect(sketch.nextElementSibling.tagName).toBe('DL');
    });

    it.each([
      ['no elevations', {}],
      ['only a minimum', { minElevationM: 1085 }],
      ['only a maximum', { maxElevationM: 1580 }],
      ['a maximum equal to the minimum', { minElevationM: 1500, maxElevationM: 1500 }],
      ['a maximum below the minimum', { minElevationM: 1600, maxElevationM: 1580 }],
      ['non-finite elevations', { minElevationM: NaN, maxElevationM: Infinity }],
    ])('has no sketch for %s', (_label, data) => {
      expect(render(ready(data)).querySelector('.resort-profile__sketch')).toBeNull();
    });

    it('has no sketch while loading, on an error, or without a profile', () => {
      const data = { minElevationM: 1085, maxElevationM: 1580 };
      expect(
        render(stateWith({ resortId: 'r1', status: 'loading', data: null })).querySelector('.resort-profile__sketch'),
      ).toBeNull();
      expect(
        render(stateWith({ resortId: 'r1', status: 'error', data: null })).querySelector('.resort-profile__sketch'),
      ).toBeNull();
      expect(render(ready(null)).querySelector('.resort-profile__sketch')).toBeNull();
      expect(
        render(stateWith({ resortId: 'other', status: 'ready', data })).querySelector('.resort-profile__sketch'),
      ).toBeNull();
    });
  });

  it('lays the card out as intro, facts grid and source note', () => {
    const c = render(
      stateWith({ resortId: 'r1', status: 'ready', data: { minElevationM: 1050, maxElevationM: 2300 } }),
    );
    const card = c.firstElementChild;
    expect([...card.classList]).toEqual(expect.arrayContaining(['card', 'resort-profile']));
    const intro = card.querySelector('.resort-profile__intro');
    expect(intro.firstElementChild.id).toBe('profile-title');
    expect([...intro.querySelectorAll('p')].every((p) => p.classList.contains('t-sm'))).toBe(true);
    const facts = card.querySelector('dl');
    expect(facts.classList.contains('resort-profile__facts')).toBe(true);
    expect([...facts.querySelectorAll('dt')].every((dt) => dt.classList.contains('muted'))).toBe(true);
    expect([...facts.querySelectorAll('dd')].every((dd) => dd.classList.contains('num'))).toBe(true);
    expect(card.lastElementChild.textContent).toBe('Profile data: OpenStreetMap contributors via OpenSkiMap (ODbL).');
    expect(card.lastElementChild.classList.contains('muted')).toBe(true);
  });

  it('puts the loading and error texts in the intro', () => {
    const loading = render(stateWith({ resortId: 'r1', status: 'loading', data: null }));
    expect(loading.querySelector('.resort-profile__intro').textContent).toContain('Loading resort profile…');
    const error = render(stateWith({ resortId: 'r1', status: 'error', data: null }));
    expect(error.querySelector('.resort-profile__intro').textContent).toContain('Could not load the resort profile.');
    expect(error.querySelector('dl.resort-profile__facts')).not.toBeNull();
  });

  it('shows the error text plus the facts', () => {
    const c = render(stateWith({ resortId: 'r1', status: 'error', data: null }));
    expect(c.textContent).toContain('Could not load the resort profile.');
    expect(c.querySelectorAll('dl dt').length).toBe(2);
  });

  it('shows the no-profile fallback', () => {
    const osm = { id: 'osm-way-1', name: 'Hill', source: 'osm', distanceKm: 2 };
    const c = render(
      stateWith({ resortId: 'osm-way-1', status: 'ready', data: null }, { selected: 'osm-way-1', res: osm }),
    );
    expect(c.textContent).toContain(
      'No detailed profile is available for this resort. It was found via OpenStreetMap.',
    );
  });

  it('shows the attribution without a copyright sign', () => {
    const c = render(stateWith({ resortId: 'r1', status: 'ready', data: null }));
    expect(c.textContent).toContain('Profile data: OpenStreetMap contributors via OpenSkiMap (ODbL).');
    expect(c.textContent).not.toContain('©');
  });

  it('is hidden and emptied with no selected row', () => {
    const c = render(stateWith({ resortId: 'r1', status: 'ready', data: null }, { selected: 'missing' }));
    expect(c.hidden).toBe(true);
    expect(c.childNodes.length).toBe(0);
    const c2 = render({ rows: [], selectedResortId: null, profile: null });
    expect(c2.hidden).toBe(true);
  });

  it('shows the region', () => {
    const c = render(
      stateWith({
        resortId: 'r1',
        status: 'ready',
        data: { region: 'Tyrol', minElevationM: 1050, maxElevationM: 2300 },
      }),
    );
    const dts = [...c.querySelectorAll('dl dt')].map((n) => n.textContent);
    const dds = [...c.querySelectorAll('dl dd')].map((n) => n.textContent);
    expect(dts).toEqual(['Region', 'Distance', 'Lifts']);
    expect(dds[0]).toBe('Tyrol');
  });

  it('keeps markup in the resort name as text', () => {
    const evil = { ...resort, name: '<img src=x onerror=alert(1)>' };
    const c = render(stateWith({ resortId: 'r1', status: 'loading', data: null }, { res: evil }));
    expect(c.querySelector('img')).toBeNull();
    expect(c.querySelector('#profile-title').textContent).toBe('About <img src=x onerror=alert(1)>');
  });
});

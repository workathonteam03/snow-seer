import { describe, it, expect } from 'vitest';
import { describeResort, DIFFICULTY_LABELS, LIFT_LABELS } from '../src/lib/resortProfile.js';

const resort = {
  id: 'a1',
  name: 'Alpendorf',
  country: 'AT',
  distanceKm: 12.34,
  lifts: 14,
  runs: 25,
  source: 'openskimap',
};

describe('describeResort', () => {
  it('builds elevation, runs and lifts sentences in order with en-GB separators', () => {
    const out = describeResort(resort, {
      minElevationM: 1050,
      maxElevationM: 2300,
      runsKm: { advanced: 10, easy: 12, intermediate: 20 },
      lifts: { drag_lift: 7, gondola: 1, chair_lift: 6 },
    });
    expect(out.hasProfile).toBe(true);
    expect(out.sentences).toEqual([
      'Between 1,050 m and 2,300 m (1,250 m vertical).',
      '42 km of downhill runs: 12 km easy, 20 km intermediate, 10 km advanced.',
      '14 lifts: 7 drag lifts, 6 chair lifts, 1 gondola.',
    ]);
  });

  it('lists difficulties easiest first and skips zeros', () => {
    const out = describeResort(resort, { runsKm: { expert: 2.5, novice: 1, easy: 0, other: 0.5, freeride: 3 } });
    expect(out.sentences).toEqual([
      '7 km of downhill runs: 1 km beginner, 2.5 km expert, 3 km freeride, 0.5 km unrated.',
    ]);
  });

  it('falls back to run counts when km are missing', () => {
    const out = describeResort(resort, { runs: { intermediate: 15, easy: 10 } });
    expect(out.sentences).toEqual(['25 downhill runs: 10 easy, 15 intermediate.']);
  });

  it('sums the drag-lift family and humanises unknown lift types', () => {
    const out = describeResort(resort, {
      lifts: { 't-bar': 2, platter: 1, 'j-bar': 1, drag_lift: 1, sky_bridge_lift: 2 },
    });
    expect(out.sentences).toEqual(['7 lifts: 5 drag lifts, 2 sky bridge lifts.']);
    expect(describeResort(resort, { lifts: { sky_bridge: 1 } }).sentences).toEqual(['1 lift: 1 sky bridge.']);
  });

  it('uses the singular for a count of one', () => {
    const out = describeResort(resort, { lifts: { gondola: 1, cable_car: 2 } });
    expect(out.sentences).toEqual(['3 lifts: 2 cable cars, 1 gondola.']);
    expect(describeResort(resort, { lifts: { gondola: 1 } }).sentences).toEqual(['1 lift: 1 gondola.']);
  });

  it('an elevation-only profile gives one sentence', () => {
    const out = describeResort(resort, { minElevationM: 725, maxElevationM: 799 });
    expect(out.hasProfile).toBe(true);
    expect(out.sentences).toEqual(['Between 725 m and 799 m (74 m vertical).']);
  });

  it('a profile with nothing usable counts as no profile', () => {
    const out = describeResort(resort, { runsKm: { easy: 0 }, lifts: {} });
    expect(out.hasProfile).toBe(false);
    expect(out.sentences).toEqual(['No detailed profile is available for this resort.']);
  });

  it('no profile for an osm resort mentions OpenStreetMap', () => {
    const out = describeResort({ id: 'osm-way-1', name: 'Hill', source: 'osm', distanceKm: 3 }, null);
    expect(out.hasProfile).toBe(false);
    expect(out.sentences).toEqual([
      'No detailed profile is available for this resort. It was found via OpenStreetMap.',
    ]);
    expect(out.facts).toEqual([{ label: 'Distance', value: '3.0 km, straight line' }]);
  });

  it('collects the facts present on the resort', () => {
    const facts = describeResort(resort, null).facts;
    expect(facts).toEqual([
      { label: 'Distance', value: '12.3 km, straight line' },
      { label: 'Lifts', value: '14' },
      { label: 'Runs', value: '25' },
    ]);
    expect(facts.map((f) => f.label)).not.toContain('Country');
  });

  it('region fact first, from the profile; absent without a region', () => {
    const withRegion = describeResort(resort, { region: 'Tyrol', minElevationM: 1050, maxElevationM: 2300 });
    expect(withRegion.facts[0]).toEqual({ label: 'Region', value: 'Tyrol' });
    expect(withRegion.facts.map((f) => f.label)).toEqual(['Region', 'Distance', 'Lifts', 'Runs']);
    const regionOnly = describeResort(resort, { region: 'Tyrol' });
    expect(regionOnly.hasProfile).toBe(false);
    expect(regionOnly.facts[0]).toEqual({ label: 'Region', value: 'Tyrol' });
    expect(describeResort(resort, { region: '  ', minElevationM: 1 }).facts.map((f) => f.label)).not.toContain(
      'Region',
    );
    expect(describeResort(resort, { minElevationM: 1 }).facts.map((f) => f.label)).not.toContain('Region');
  });

  it('exports labels in easiest-first order', () => {
    expect(Object.keys(DIFFICULTY_LABELS)).toEqual([
      'novice',
      'easy',
      'intermediate',
      'advanced',
      'expert',
      'freeride',
      'extreme',
      'other',
    ]);
    expect(LIFT_LABELS.platter).toEqual(LIFT_LABELS.drag_lift);
  });
});

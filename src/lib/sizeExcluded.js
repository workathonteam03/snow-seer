/**
 * Hand-kept list of ski areas that never count as large: their lift count is treated as missing, so they can only
 * be listed among the nearest or when everything fits. Matched by id, because OpenSkiMap ids are stable while names
 * change with the English-name rules.
 */
export const SIZE_EXCLUDED_AREAS = Object.freeze([
  {
    id: 'e7e3d13c43352fdc607042da471a26e824b7a195',
    name: 'Dolomiti Superski',
    reason: 'ski-pass alliance, 462 lifts summed over separately listed member resorts',
  },
  {
    id: '53a8bb068ae7f82160a4c6e2df63ee3a724b62dd',
    name: 'Ski amadé',
    reason: 'ski-pass alliance; Schladming Dachstein, Snow Space, Gastein and others are listed on their own',
  },
  {
    id: 'ab64447adfc4646992e5e055f531038d949a74b2',
    name: 'Evasion Mont Blanc',
    reason: 'ski pass over unlinked areas; Megève, Les Contamines and Saint-Gervais are listed on their own',
  },
  {
    id: 'd1b585cc584728f3323f76415a632f783c4ac52f',
    name: 'Espace Haute Maurienne Vanoise',
    reason:
      'ski pass over unlinked areas, 77 lifts; Val Cenis, La Norma, Aussois, Bonneval-sur-Arc and Valfréjus are listed on their own',
  },
  {
    id: '6ba2dc0dcd1457fd7014eb8e6e3c0cf21a1e3704',
    name: 'Sälen',
    reason:
      'destination entry whose 99 lifts are exactly Högfjället + Tandådalen + Lindvallen + Hundfjället, each listed on its own',
  },
  {
    id: '17b19c745f7d69545421bdb985f0b981abfc70ae',
    name: 'Grindelwald - Männlichen (Schlittelpiste)',
    reason: 'unreliable size; 123 of its 141 "lifts" are railway segments',
  },
]);

/** The ids of `SIZE_EXCLUDED_AREAS`. */
export const SIZE_EXCLUDED_IDS = new Set(SIZE_EXCLUDED_AREAS.map((area) => area.id));

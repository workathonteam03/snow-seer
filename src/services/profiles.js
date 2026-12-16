/**
 * Lazy access to the bundled ski-area profiles (own chunk). The module is imported once and
 * shared by every `get`; a rejected import is dropped from the cache so the next `get` retries.
 * Overpass resorts (`osm-` ids) have no profile and never trigger the import.
 */
export function createProfileLoader(importFn = () => import('../data/skiAreaProfiles.json')) {
  let cache;
  const load = () =>
    (cache ??= importFn().then(
      (m) => m?.default ?? m,
      (err) => {
        cache = undefined;
        throw err;
      },
    ));

  return {
    async get(id) {
      if (typeof id !== 'string' || id.startsWith('osm-')) return null;
      const profiles = await load();
      return profiles && Object.hasOwn(profiles, id) ? profiles[id] : null;
    },
  };
}

/**
 * "Latest request wins" guard (Invariant 5). Each `next()` aborts the previous
 * request's controller and makes the previous ticket stale.
 */
export function createLatestGuard() {
  let current = null;
  return {
    next() {
      if (current) current.controller.abort();
      const entry = { controller: new AbortController() };
      current = entry;
      return {
        signal: entry.controller.signal,
        isCurrent: () => current === entry,
      };
    },
  };
}

/**
 * Tracks explicit user location commits. `mark()` returns a check that stays
 * true until the next `commit()`, so a slow request started earlier (e.g. the
 * startup geolocation) can tell that the user has chosen a location since.
 */
export function createCommitTracker() {
  let count = 0;
  return {
    commit() {
      count += 1;
    },
    mark() {
      const at = count;
      return () => count === at;
    },
  };
}

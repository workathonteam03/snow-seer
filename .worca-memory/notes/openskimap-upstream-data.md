---
name: openskimap-upstream-data
description: Read before changing scripts/update-resorts.mjs or adding a field to src/data/skiAreas.json from the OpenSkiMap export.
paths: scripts/update-resorts.mjs, src/lib/skiAreas.js, src/data/skiAreas.json, tests/skiAreas.test.js
updated: 2026-12-16T15:25:47.085Z
author: Pavlov Andrey
---

- Upstream `https://tiles.openskimap.org/geojson/ski_areas.geojson` is served gzip-encoded with no Content-Length. On 2026-12-16 it was about 4.7 MB over the wire and 21 MB decoded, with 12,359 features. Use `curl --compressed` to fetch it. Every feature has all of these properties, even when the value is empty: `activities, id, name, places, runConvention, sources, statistics, status, type, viewportHint, websites, wikidataID`. `properties.websites` is always an array, often `[]`. `wikidataID` can be `null`.
- `websites` values are raw OSM tags and include junk. Among the bundled areas on 2026-12-16 there were 8 bad values: bare hosts with no scheme (`skimu.cz`), a typo scheme (`hhttps://…`), and plain text instead of a URL (`Montage Mountain Ski Resort`). Validate them with `new URL()` and allow only http(s). About 6% of the values are `http:`, about 2% are Facebook or Instagram pages, and 69 areas list more than one site; the first entry is not always the main site.
- `scripts/update-resorts.mjs` has no main guard and no exports: it calls `main()` when imported. Tests run it as a child process, and its pure logic lives in `src/lib/skiAreas.js`. It imports `pinyin-pro`, so it fails with ERR_MODULE_NOT_FOUND until `npm install` has run. A worca worktree has no `node_modules`.
- Key-order trap: `tests/skiAreas.test.js` asserts that `originalName` is the last key of a record (`Object.keys(b).at(-1)`) and that `a-polygon` has exactly `['id','name','lat','lon']`. Any new optional key must go before `originalName`.

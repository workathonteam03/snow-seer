# Snow Seer

A three-step ski-resort planner: search, ranked overview, resort detail. Pick a location and a date. Snow Seer finds ski resorts near you, fetches their
forecast, and tells you per resort whether to **GO**, take **MAYBE** or stay home (**NO-GO**). It also shows severe
weather alerts, road-safety warnings, a rule-based "Why this score?" hint, a skier-level selector with a per-level **Match
Score**, a **❄️ POWDER ALARM** badge, a 7-day outlook with a **GOLDEN SKI DAY 🏆** and a two-resort comparison.

**Layout.** A brand header (snowflake mark, "Snow Seer", "Less forecasting. More skiing." and a round profile-avatar
placeholder at the right), then one of three steps:

- **Search** (`#/`): a hero with a sunrise mountain scene and gentle snowfall (the snowfall stops with reduced motion),
  the headline with a static GO / MAYBE / NO-GO legend, and a white search card that holds every control (place or
  **Use my location**, **Maximum distance**, date, skier level, **Check conditions**), beside the headline from the `lg`
  breakpoint.
- **Resorts** (`#/resorts`): a step bar (Search · Resorts · Resort) with a one-line search summary and **Change
  search**, the weather alerts, and the **ranked resorts** with GO / MAYBE / NO-GO. The ranked list is one list of rows:
  a card on small screens and a column grid (rank, resort, verdict, score, fresh snow, wind, lifts · runs, compare) under
  a column header from 1200 px. Snow depth, temperature and country are not in the list; the compare view still shows them.
  Above the list are the **Search radius** buttons (50, 100, 200 or 400 km) and a **Sort by** select. A count line such as
  "Showing the 10 nearest and the 20 largest of 95 resorts within 100 km." appears when more resorts were found than are
  listed, and a hint offers a wider radius when fewer than 5 are listed. The **Best this week** line names the listed
  resort and day with the best golden day and links to it.
- **Resort** (`#/resort/<id>`): **All resorts**, the road-safety banners, the **decision card** (score ring, four stat
  tiles (temperature, wind, fresh snow, snow depth), a one-line summary, the hourly chart and an expandable **Details**
  section), the **7-day outlook**, the **resort profile** and the "Why this score?" hint.

The look is a light "bluebird day" palette: snow-white grounds, white cards, navy text and one cyan accent. Status is
always a word plus its icon and colour, never colour alone.

Icons and illustrations are local inline SVG; there are no
web fonts, no CDN and no photos (Inter is used only if it is installed locally, otherwise the system font).

Built with vanilla JavaScript (ES modules), Vite, Tailwind CSS v4, `marked` + `DOMPurify` and Vitest.

## Quick start

```bash
npm install
npm run dev              # http://localhost:5173
PORT=3000 npm run dev    # any port; when PORT is set, a busy port fails instead of moving
npm test                 # unit tests (Vitest)
npm run lint             # ESLint and Prettier check; fails on any finding
npm run format           # rewrite the JS with Prettier
npm run build            # production build in dist/
npm run preview          # serve dist/
npm run update-resorts   # refresh the OpenSkiMap resort dataset and resort profiles
NODE_USE_ENV_PROXY=1 npm run update-resorts   # the same behind a corporate proxy
```

Releases are automated with release-please; see "Releasing".

## Steps and URLs

The search lives in the URL, so the Back button, a reload and a copied link all bring you to the same step and search:

| Route | Step |
|---|---|
| `#/` | Search |
| `#/resorts?…` | Resorts overview |
| `#/resort/<id>?…` | Resort detail (`<id>` is URL-encoded) |
| `#/legal?…` | Legal notice (page) |
| `#/privacy?…` | Privacy (page) |
| `#/changelog?…` | What's new (page) |

Every route takes the same query: `loc` (place label), `lat` and `lon` (4 decimals), `date` (`YYYY-MM-DD`), `level` and
the optional `radius` (`50`, `100`, `200` or `400`, in km; absent means automatic).
Example: `#/resorts?loc=Munich&lat=48.1374&lon=11.5755&date=2026-12-17&level=intermediate`.
The pages also carry the step they were opened from: `from=resorts` or `from=resort&rid=<id>` (no `from` means
Search), so their Back link returns to that step with the same search. A page never loads data, redirects or shows a
notice, and the step bar is hidden there.

- An unknown path opens the Search step. Invalid or out-of-range coordinates count as no location, and a result step
  without a location goes back to Search.
- A missing date means today. A date outside the 7-day forecast window is replaced with today and a notice says "That
  date is outside the 7-day forecast – showing today instead." An unknown level falls back to the default.
  Any other `radius` value counts as automatic.
- Choosing a radius above the list replaces the current history entry, so Back does not walk through every radius tried.
  A search from the Search step uses the Maximum distance chosen there (Automatic by default). The sort order is not
  part of the URL.
- A detail link for a resort that is not in the list for that search opens the overview of the same search with "That
  resort is not in the list near <place>. Pick one below."
- After a step change the page scrolls to the top and focus moves to the step heading; a polite `aria-live` status
  announces the loading and the result, and `document.title` names the step ("Resorts near Munich – Snow Seer", "<resort>
  – Snow Seer").

## How it works

1. **Location.** There is no default location and no permission prompt on page load. Snow Seer locates you
   automatically only when the browser reports the geolocation permission as already **granted**; otherwise it shows an
   empty state ("Enter a city or use your location to see ski conditions.") with the cursor in the city field, and
   loads nothing until you type a city or click **Use my location** (8 s timeout, a spinner while locating). When the
   position fails you get "Couldn't get a position, try again or type a city" or "Took too long, try again"; when
   location access is blocked, a hint stays under the button until it is allowed again. Every selected location is
   logged to the console: `[SnowSeer] Location selected: <label> lat <lat> lon <lon>`. After a successful position one
   Nominatim (OpenStreetMap) reverse lookup (3 s timeout) names the nearest town, e.g. "Sofia (42.6701, 23.3713)"; with
   no name, or on any failure, the label stays "My location (…)".
2. **City search.** Typing (debounced 600 ms, at least 2 characters) only **previews** the matching places
   (`Vail, Colorado, United States`) via the Open-Meteo geocoding API, up to 10. When places carry exactly the typed name,
   only those are listed; places with a ski area within 25 km come first, then the geocoder's order. Both the "St." and
   "St" spellings are tried. Press **Enter** or click **Check conditions** to load the place when one matches; when
   several do, they are listed and nothing loads until you pick one. Clicking a listed place loads that place.
   Typing alone never queries OpenStreetMap or the weather API. **Check conditions**
   navigates to the Resorts overview (`#/resorts?…`) for that search; with an empty field it opens the overview of the
   current location, or puts the cursor in the city field when there is none.
3. **Resorts.** Two real sources, tried in order; the app never shows
   sample or demo resorts:
   - **OpenSkiMap dataset (primary).** `src/data/skiAreas.json` bundles about 5,100 named OpenSkiMap ski areas
     (`{id, name, lat, lon, country?, lifts?, runs?, elevationM?, website?}`, `elevationM` = the mid-mountain height `(min+max)/2` from the
     OpenSkiMap elevation statistics, used for the forecast; `runs` = downhill runs: the centroid of each area's geometry, coordinates rounded to 5
     decimals; abandoned/disused and nordic-only areas are dropped). It is loaded lazily as a separate chunk, not in
     the main bundle. It is searched in widening rings of 50 → 100 → 200 → 400 km (`SEARCH_RADII_M`), stopping at the
     first ring that holds a resort. A chosen search radius is the first ring instead, and the search widens from there
     only when that radius holds no resort. When the search had to widen, an info message says "No resorts within
     50 km. Searching within 100 km instead (closest: N km)." with the radius it started from, the radius it used and
     the real distance of the nearest listed resort.
     - **Which resorts are listed.** All of them when the radius holds 30 or fewer (`RESORT_LIMIT`). Otherwise the
       **10 nearest** (`NEAREST_KEPT`) plus the **20 largest** of the rest, that is those with the most lifts. Resorts
       without a lift count come last, and ties go to the nearer one.
     - **Same name.** Two areas with the same name within 15 km of each other (`SAME_NAME_AREA_KM`) are one resort, and
       the one with more lifts stands for it. Further apart, the nearest one wins.
     - **Never counted as large.** The entries of `SIZE_EXCLUDED_AREAS` (`src/lib/sizeExcluded.js`) have a lift count
       that does not describe one resort, so it is treated as missing. They can still appear among the nearest or in a
       short list. Dolomiti Superski, Ski amadé, Evasion Mont Blanc and Espace Haute Maurienne Vanoise are ski passes
       over resorts that are listed on their own; Sälen is a destination entry that sums four areas listed on their
       own; for Grindelwald - Männlichen (Schlittelpiste) most of the "lifts" are railway segments.
   - **Overpass (last resort)**, only when the dataset cannot load or is empty: OpenStreetMap `node` and `way` features
     with `sport=skiing` (`out center`) in the same 50 → 100 → 200 → 400 km rings, tried on overpass-api.de,
     overpass.kumi.systems and overpass.private.coffee in that order (about 10 s timeout each; the first valid JSON
     wins). An answer with a `remark` (Overpass runtime error or timeout), an HTML/XML page or any non-JSON content
     type counts as a failed mirror, and the next mirror is tried. Nameless entries are skipped, duplicates are merged
     by id and by name (the nearest wins), and the **nearest 30** are kept, because Overpass gives no lift counts. A
     chosen radius is the first ring here too. Note: some Overpass rows may be individual pistes or lifts rather than
     whole resorts.

   **Search radius.** The pressed button is the radius the list really covers, so it can be wider than the chosen one.
   The number of resorts within each radius is counted from the bundled dataset with the same deduplication as the list,
   without a network call. A radius is disabled only when it holds no resort or would give exactly the same list as the
   radius in use; a wider radius can change a full list, because it can bring in larger resorts. When more resorts were
   found than are listed, the count line says "Showing the 10 nearest and the 20 largest of 95 resorts within 100 km."
   (with Overpass "Showing the nearest 30 of 34 within 200 km."). With 1 to 4 resorts listed, a hint above the list says
   so ("Only 3 resorts within 50 km.") and offers the next radius in which more resorts were found, with the number it
   would list ("Search within 100 km (13 resorts)"); it has no button when no wider radius holds more. With Overpass the
   wider rings have not been asked, so the hint offers the next ring without a count.

   **Maximum distance.** The select in the search card sets the same radius before the search: Automatic (default), 50,
   100, 200 or 400 km, as a straight-line distance, not a driving distance. It shares the `radius` value and URL
   parameter with the buttons above the list. Changing it loads nothing until you start a search, and **Change search**
   opens the form with the radius chosen for the current search (Automatic when none was chosen). When the chosen
   distance holds no resort, the search still widens as described above.

   Links and facts: the ranked rows and the decision card link to the resort on openskimap.org (`?obj=<id>`);
   Overpass-fallback resorts link to the map position instead (`#zoom/lat/lon`). On the Resorts overview, lifts, runs
   (downhill runs) from the bundled dataset are shown in each row ("12 lifts · 34 runs"), and lifts, runs and country in the
   compare view. On the resort detail
   step the decision card's facts line shows country, lifts, runs and the link, and the resort profile below repeats the counts
   with more detail. Unknown values are omitted, and a recorded 0 is shown as 0. The decision card also has a
   **Directions** link (Google Maps, with only the resort's position as the destination) and, when the dataset has one,
   a **Website** link to the resort's own site. These are all plain links, with no network calls.

   To refresh the data run `npm run update-resorts`: it re-downloads the OpenSkiMap ski areas and writes two files
   from the same export, `src/data/skiAreas.json` (override with `--output`) and `src/data/skiAreaProfiles.json`
   (override with `--profiles-output`); commit both. The profiles file must stay within a **1.2 MB** budget: over it,
   the script fails and writes neither file. Behind a corporate proxy Node's `fetch` needs
   `NODE_USE_ENV_PROXY=1 npm run update-resorts`; offline, convert a downloaded file with
   `node scripts/update-resorts.mjs --input <file.geojson>`.
   To add only the website addresses to the bundled areas, leaving every other value and the profiles as they are, run
   `node scripts/update-resorts.mjs --websites-only` (`--input` works here too).
4. **Weather.** Two batched Open-Meteo requests per load, made together: **mid-mountain** (the resorts with
   `elevationM`, with `elevation=` per resort) for the conditions, verdict, score, hourly chart and outlook, and
   **resort location** (all resorts, no `elevation`) for the road warnings and as the ski forecast of resorts without
   elevation data. The decision card says which height the values are for ("Forecast for N m"). Both use
   `forecast_days=7`, `past_days=2`, `timezone=auto`; hourly temperature, apparent temperature,
   snowfall, precipitation, rain, wind, wind gusts, visibility, snow depth and `weather_code`).
   The two past days are input to the fresh-snow sum only and are never shown. Changing the date
   (today … today + 6) or the skier level, opening a resort or going back to the overview re-uses the loaded forecast
   and makes no new request while it is fresh, and neither does sorting; a new location or radius (or **Retry**) does. A forecast 1 hour old or older, or
   from an earlier day, is fetched again on the next search, date or step change, or when you return to the tab. A day
   before today never stays selected there (#43).
5. **Date.** The **Today / Tomorrow** toggle sets the date in one click; the **Other date** field picks any day in the
   7-day window (then neither toggle button is pressed). The hero headline follows the date ("Is tomorrow a ski day?").
6. **Ranking and selection.** The overview ranks the resorts (see [Ranking](#ranking)); open one by its name to see its
   detail (`#/resort/<id>?…`) with the decision card, hourly chart, 7-day outlook, profile and the "Why this score?" hint.
   **All resorts** on the detail goes back to the overview. Distances are **straight-line** (great-circle) distances
   from your location, not road distances; the UI labels them "12.3 km, straight line". On the overview, tick two
   resorts and press **Compare (2/2)** to open the side-by-side comparison.

### Fallbacks and errors

| Situation | Behaviour |
|---|---|
| OpenSkiMap dataset has no ski area within 50 km (no radius chosen) | The wider rings (100, 200, 400 km) are searched; an info message names the radius used and the real distance of the nearest resort ("No resorts within 50 km. Searching within 100 km instead (closest: N km).") |
| No resort within the chosen radius | The wider rings are searched; the info message names the chosen radius ("No resorts within 100 km. Searching within 200 km instead (closest: N km).") and the button of the ring that was used is pressed |
| No ski area within 400 km | No resorts + an inline warning banner "No ski resorts found within 400 km." that stays; Overpass is not asked when the dataset loaded |
| Dataset cannot load or is empty | Overpass mirrors are queried in order, ring by ring from the chosen radius (50 km without one); the hint offers the next ring without a count |
| Dataset unavailable and every Overpass mirror fails (timeout, HTTP error, bad JSON, `remark`, non-JSON type) | No resorts + a red inline error banner that stays until closed; the search radius buttons stay visible, and choosing another radius or the next location search retries |
| Weather request fails (timeout 15 s, HTTP error) | Values show "—", the status is UNKNOWN (grey), the score ring shows "–" / **No data**; an inline error banner with **Retry** |
| No location yet | Empty state asking for a city or your location; no resort, weather or Overpass request is made |
| Geolocation denied / blocked | A hint under **Use my location** says location is blocked and how to enable it; it stays until a position succeeds or the permission changes. No location is selected |
| Position unavailable | Warning toast "Couldn't get a position, try again or type a city" |
| Timeout (8 s) | Warning toast "Took too long, try again" |
| Geolocation unsupported | A hint under **Use my location**: the browser can't share its location, type a city instead |
| City not found / geocoding unreachable | Inline message under the location input |

**Messages.** Messages that close by themselves appear as toasts in the bottom-right corner, outside the page flow, so
nothing jumps: info and success close after 4 s, warnings from your own action after 7 s (with a close button). A toast
pauses while the pointer is over it or focus is inside it. At most 3 messages show at once (the oldest goes first), and
a repeated message never stacks: it replaces the shown one, restarts its timer and pulses briefly. Blocking errors and
system warnings stay inline above the decision card until they are fixed or closed.

## Daily values

For the selected date, in the resort's local time zone:

- **Snow forecast** (24 h snowfall) = sum of the hourly snowfall from **16:00 the previous day to 16:00** on the date
  (cm). Snow that fell after the lifts closed counts for the next morning.
- **Fresh snow** (3-day weighted) = `w(D) + 0.5·w(D−1) + 0.25·w(D−2)`, where `w(X)` is the 16:00→16:00 window ending on
  day X. It uses the two past days that the forecast request adds (history is input only). The decision, the Match
  Score and the SNOW_FRESH reason read this value.
- The **calendar-day sum** of all 24 hourly snowfall values is kept separately for the road-safety chains rule.
- Over the ski hours **09:00–16:00** (8 hourly samples): **temperature** = mean, **feels-like** (apparent temperature) =
  mean, **snow depth** = last known value (m → cm), **precipitation** = sum. **Wind**, **gusts** and **rain** (mm/h) =
  the **2nd-highest** ski hour, **visibility** = the **2nd-lowest**, so one outlier hour cannot decide the day and a
  veto needs at least two hours beyond its limit. A lone sample is used as is.
- Missing samples are ignored; a value with no samples is "unknown".
- Snowfall, precipitation, temperature, feels-like and snow depth are rounded to 0.1 before the decision, so
  floating-point sums cannot flip the "> 2 cm" or "> 15 cm" boundaries. The powder alarm and the 7-day outlook use the
  rounded snowfall of the 16:00→16:00 window; the snow-chains rule uses the rounded calendar-day sum.

## Decision thresholds

Units: °C, cm of fresh snow per 24 h, km/h of wind, metres of visibility, mm/h of rain.
**Intermediate is the default and equals the specification.**

| Threshold | Beginner | Intermediate (spec) | Expert | Powder Chaser |
|---|---|---|---|---|
| Ideal temperature (score; inclusive) | −8 … +2 | −10 … +2 | −12 … −3 | −12 … −3 |
| Fresh snow reason (SNOW_FRESH strictly above) | 2 | 2 | 2 | 2 |
| MAYBE wind from (cap) | 20 | 30 | 40 | 40 |
| NO-GO wind (strictly above, veto) | 35 | 50 | 65 | **55** |
| NO-GO cold (strictly below, veto) | −15 | −20 | −28 | −28 |
| Heavy rain NO-GO (from, mm/h, veto) | 4.0 | 4.0 | 4.0 | 4.0 |
| Bare ground NO-GO (snow depth below, cm, veto) | 5 | 5 | 5 | 5 |
| Light rain MAYBE (from, mm/h, cap) | 0.1 | 0.1 | 0.1 | 0.1 |
| Low visibility MAYBE (below, m, cap) | 1000 | 1000 | 1000 | 1000 |
| Gust MAYBE from (km/h, cap) | 45 | 60 | 70 | 70 |
| Gust NO-GO (strictly above, km/h, veto) | 60 | 80 | 95 | 90 |
| Comfort wind (score plateau up to, km/h) | 15 | 20 | 25 | 25 |
| Thin base MAYBE (snow depth 5 … below 20, cm, cap) | 20 | 20 | 20 | 20 |

Expert is the former "Advanced" level. Powder Chaser has Expert's safety limits except a lower storm-wind limit
(55 km/h), so a 60 km/h day with 30 cm of fresh snow is still NO-GO for a Powder Chaser. Its gust limit is 90 km/h (Expert 95).

The **cold veto uses the air temperature**: apparent temperature already folds in wind, which has its own veto. The
Match Score uses the **feels-like** temperature (air temperature when feels-like is unknown).

"Light rain" is `0.1 ≤ rain < 4.0` mm/h (0.1 mm/h is Open-Meteo's resolution), "heavy rain" is `≥ 4.0` mm/h, and "low
visibility" is below 1000 m (the WMO definition of fog).

The status is shown as "Maybe"; the internal code remains `CAUTION`.

**Rule order (hybrid status):**

1. No forecast for the date → **UNKNOWN** (grey), no score.
2. Any NO-GO safety trigger (wind, gusts, cold, heavy rain), or a known forecast snow depth below 5 cm (bare ground; not a
   safety alert) → **NO-GO** (red). A veto always wins: no score, bonus or level lifts it.
3. Otherwise, if temperature, fresh snow or wind is unknown → **MAYBE** (amber) with "incomplete data".
4. Otherwise the **Match Score** decides: **GO** from 75, **MAYBE** 45–74, **NO-GO** below 45 ("not worth the trip";
   this NO-GO raises no safety alert).
5. Any MAYBE trigger (wind or gusts between their MAYBE and NO-GO limits, light rain, low visibility, a known snow base of 5 to
   below 20 cm) caps a GO at **MAYBE**. A cap never lifts a NO-GO-by-score.

The status is always shown as a word next to its colour (pill, ring, summary).

### Match Score

`evaluateConditions(conditions, level)` (in `src/lib/decision.js`) returns the status, the displayed `score`, the
`rawScore` and a `confidence`; `scoreConditions(conditions, level)` returns the displayed score. The raw score comes
from `matchScore(conditions, profile)` in `src/lib/matchScore.js`:

```
raw   = clamp(round(100 × Σ(weight × factor) / Σ(weights of the known factors)), 0, 100)
snow  = freshShare × curve(fresh) + (1 − freshShare) × clamp(baseDepth / 100 cm)    (one part alone if the other is unknown)
curve(fresh) = 1 − exp(−min(fresh, avalancheSnow) / freshK)
```

`fresh` is the 3-day weighted fresh snow. Each factor is clamped to [0, 1]:

- **wind** = 1 up to the level's comfort wind, then falling linearly to 0 at the NO-GO wind limit.
- **temperature** (feels-like) = 1 inside the ideal range; below it, falling linearly to 0 at the NO-GO cold limit;
  above it, falling to 0 over `warmSpanC` (10 °C).
- **gusts** = 1 up to the gust MAYBE limit, then falling linearly to 0 at the gust NO-GO limit.
- **visibility** = `visibility / 5000 m`; **rain** = `1 − rain / 4.0 mm/h`.

Snow, wind and temperature are core: a missing one is dropped (weights renormalised) and the status is capped at
MAYBE. Visibility, rain and gusts are optional: a missing one scores a **neutral 0.5**. A missing snow depth falls back to the fresh-snow score alone and a missing feels-like to the air temperature. The `PARTIAL_DATA` info
reason appears whenever an optional value (visibility, rain, gusts, snow depth, feels-like) is
missing, and `confidence` is `full` (everything known), `partial` (something missing) or `none` (no forecast for the
date).

| Level | Snow | Wind | Temp | Vis | Rain | Gust | freshShare | freshK (cm) | Comfort wind | Gust MAYBE / NO-GO | warmSpanC |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Beginner | 0.25 | 0.25 | 0.25 | 0.10 | 0.10 | 0.05 | 0.30 | 5 | 15 | 45 / 60 | 10 |
| Intermediate | 0.35 | 0.20 | 0.20 | 0.10 | 0.10 | 0.05 | 0.50 | 8 | 20 | 60 / 80 | 10 |
| Expert | 0.40 | 0.15 | 0.15 | 0.10 | 0.10 | 0.10 | 0.65 | 12 | 25 | 70 / 95 | 10 |
| Powder Chaser | 0.45 | 0.15 | 0.10 | 0.10 | 0.10 | 0.10 | 0.80 | 15 | 25 | 70 / 90 | 10 |

There are no penalty or bonus terms (`windPenalty`, `coldPenalty` and `powderBonus` are gone): the plateaus and the
snow curve carry that. A Powder Chaser's weights and `freshShare` favour new snow; a Beginner's favour calm, mild
conditions.

**Worked reference day.** Intermediate, 10 cm of fresh snow, 80 cm base, −5 °C, 15 km/h wind, gusts under 60 km/h,
10 km visibility, no rain: snow = 0.5 × (1 − e^(−10/8)) + 0.5 × 0.8 ≈ 0.757; every other factor = 1. Score =
100 × (0.35 × 0.757 + 0.65) ≈ **92** (GO).

The displayed score is capped to its status so the ring never contradicts the badge:

| Status | Displayed score |
|---|---|
| GO | raw (75–100) |
| MAYBE | at most 74 |
| NO-GO | at most 44 |
| UNKNOWN | no score (`null`); the ring shows "–" and "No data" |

There is no lower clamp: a capped MAYBE day can show a low number; its colour and word come from the status.

### Ranking

The recommended order is the same at every width: status **GO → MAYBE → NO-GO → UNKNOWN**, then the higher **raw** Match Score (the
displayed number can be capped, so it does not rank), then the
nearer resort, then the name.

**Sort by** changes only the order in which the rows are shown:

| Option | Order |
|---|---|
| Recommended (default) | the order above |
| Distance (nearest first) | straight-line distance |
| Fresh snow (most first) | the fresh snow shown in the row (24 h to 16:00) |
| Size (most lifts first) | number of lifts |

Resorts with a missing value come last, and ties keep the recommended order. The rank number (#) is always the resort's
recommended rank, so under another sort the numbers do not run 1, 2, 3.

### Severe weather alerts

| Alert | Level | When |
|---|---|---|
| Storm-force wind | danger | wind above the level's NO-GO limit |
| Lift-closing gusts | danger | gusts above the level's gust NO-GO limit |
| Extreme cold | danger | temperature below the level's NO-GO limit |
| Heavy rain – wet-snow avalanche risk | danger | rain ≥ 4.0 mm/h |
| Blizzard risk | danger | fresh snow ≥ 5 cm in the 24 h to 16:00 **and** wind ≥ the level's MAYBE limit |
| Heavy fresh snow – avalanche risk | warning | fresh snow ≥ 30 cm in the 24 h to 16:00 |

Alerts follow the selected skier level, so every NO-GO caused by a safety veto shows at least one danger alert. A NO-GO
only because the Match Score is below 45 ("not worth the trip") is not a safety alert. The bare-ground NO-GO (snow depth
below 5 cm) likewise raises no severe-weather alert.

The first 3 alerts are shown above the list; the rest are behind "Show N more weather alerts".

### Powder alarm

A **❄️ POWDER ALARM** badge appears in the ranked rows, the decision card and the 7-day outlook when the
fresh snow is **more than 15 cm in the 24 h to 16:00** (the rounded sum, so 15.0 cm does not trigger). The badge glows and
pulses gently; with `prefers-reduced-motion: reduce` the pulse stops and the static glow stays. The snowflake is
decorative; the words "POWDER ALARM" carry the meaning.

### Road safety

For the **selected resort on the selected date**, urgent banners appear above the weather alerts
(`src/lib/roadSafety.js`). The snow-chains rule still uses the calendar-day sum, not the 16:00 window: all 24 hours of the day count, because people drive up early:

| Banner | Level | When |
|---|---|---|
| HIGH RISK OF BLACK ICE | danger | any hour with freezing drizzle or freezing rain (WMO `weather_code` 56, 57, 66, 67), or rain > 0 at −2 … +1 °C in the same hour |
| SNOW CHAINS RECOMMENDED | warning | 20 cm or more of fresh snow over the day |

Both warnings are for the **resort area** and say so: check road reports for your route; local authorities decide
whether chains are required. Road warnings use the forecast at the resort location (valley level), not mid-mountain.

### Golden ski day

The **7-day outlook** under the decision card shows a Match Score trend line and one button per day (date, status
word, score, powder alarm). Clicking a day selects that date and re-ranks every resort. The **GOLDEN SKI DAY 🏆** is the
GO or MAYBE day with the **highest raw Match Score**, then the **most fresh snow** (rounded to 0.1 cm), then the
**least wind**, then the **earliest** date. NO-GO and UNKNOWN days are never golden; when no day qualifies the outlook
says "No golden ski day this week". The ranked rows, the decision card and the comparison show the same
golden day.

**Best this week.** A line above the ranked list names the best golden day among the listed resorts, for example "Best
this week of the 30 listed resorts: <resort> on <day> (GO, score 92)."; the resort and day link to the resort detail on
that date. Golden days are compared by the rule above, and ties go to the nearer resort, then the name. It covers only
the listed resorts, not every resort within the radius, and past days are never suggested. When no listed resort has a
golden day it says "No golden ski day this week at the N listed resorts." The line is hidden while results are loading,
when the weather failed to load and when no resort is listed (`src/lib/bestWeek.js`).

## Hourly chart

Below the verdict, the decision card charts the selected day **hour by hour from 08:00 to 17:00 in the resort's local
time** (wider than the 09–16 window of the daily values). Four stacked metric cards share one time axis: temperature,
snowfall (cm/h bars), wind and visibility (capped at "10+ km"). Each card's header gives the day's range and unit (for
example "Wind 3–5 km/h") and a compact legend of the level's limits (ideal band and cold limit, wind caution and
no-go, 1 km visibility). A limit is drawn as a line only when it lies near the data, and the ideal band only when it
covers part of the plot, so a calm day is not squashed by a far-away limit. A dry day collapses snowfall to one
"No snowfall expected" row (the tooltip still reports 0). The chart fills the width of the card with no horizontal
scroll, and the hover readout is a bar above the chart that wraps on narrow screens. Missing samples are gaps, never 0. One hint above the chart reports the single
most important change, safety first: **wind > visibility > snow > temperature** (e.g. "Wind picks up after 13:00 (up to 35
km/h; Intermediate limit 30).", "Snow stops by 11:00."). Hover or tap an hour, or focus the chart and use the arrow
keys, Home, End and Escape, to see all four values. "Show hourly table" gives the same numbers as text;
on narrow screens the table scrolls sideways inside its own box.

## Resort profile

The Resort detail shows an **About <resort>** card with up to three sentences (elevation range and vertical drop, km
of downhill runs by difficulty, lifts by type) and a short fact list (distance, lifts, runs).

- **Where the text comes from.** `src/data/skiAreaProfiles.json` holds the OpenSkiMap `statistics` of each ski area,
  generated offline by `npm run update-resorts` from the same export as `skiAreas.json`. The text is built in the
  browser by `src/lib/resortProfile.js`; no request is made for it.
- **Lazy chunk.** `src/services/profiles.js` loads the file with a dynamic `import()`, so it is a separate chunk that is
  fetched only when the first resort detail opens, then cached (a failed load is retried on the next detail).
- **Fallback.** Resorts found via Overpass (ids starting with `osm-`) and areas without usable statistics show "No
  detailed profile is available for this resort." (plus "It was found via OpenStreetMap." for Overpass resorts). The
  attribution line reads "Profile data: OpenStreetMap contributors via OpenSkiMap (ODbL)."

## Why this score?

The Resort detail step shows a short "Why this score?" hint under the resort profile. It is built locally by
`buildScoreHint` (`src/lib/scoreHint.js`) from the decision, the Match Score and the resort profile, in six parts:

1. **Verdict**: the status word, the displayed score and the level, e.g. "MAYBE · 64/100 for Intermediate".
2. **Safety first**: the weather alerts and road-safety warnings, danger before warning.
3. **What moved the score**: two to four forecast values with the level's rule, ordered by how far each pulled the
   Match Score from neutral (its weight × distance from 0.5); missing values are left out.
4. **What holds it back**: the MAYBE caps and NO-GO vetoes from the decision, and a capped score.
5. **About the resort**: elevation, size and the run mix. The mix counts the level's difficulties (Beginner: beginner,
   easy; Intermediate: intermediate; Expert: advanced, expert, extreme; Powder Chaser: those plus freeride) as a share
   of the run km (or runs): from 30 % "a good fit", from 10 % "a partial fit", below "little". It never changes the score.
6. The safety disclaimer, then the note "Based on the forecast and resort data. No AI."

No chat, no free text, no buttons: the hint makes no network request and uses no AI.

## Footer and legal pages

Every step and page shares one footer: company, contact, the Legal notice and Privacy links, the safety disclaimer,
the data sources, the copyright and the version line. All company data lives in `COMPANY` in `src/config.js`. Values
that are not known yet (legal form, registered address, UIC/ЕИК, VAT number, managing director) are `null` and are not
shown until the real values are known; never fill in a guess. The Legal notice says the team is not yet a registered
company while `uic` is `null`. The pages are `#/legal` (Legal notice), `#/privacy` (Privacy) and `#/changelog`
(What's new, the bundled `CHANGELOG.md`).

## Releasing

Releases are automated with [release-please](https://github.com/googleapis/release-please) from the pull request
titles ([Semantic Versioning](https://semver.org/)). The current version is v1.2.0, the first one under release-please.

- **PR titles follow Conventional Commits:** `feat:` → minor, `fix:` → patch, `feat!:` or a `BREAKING CHANGE:` footer
  → major (for example changed shareable routes). `docs:`, `chore:`, `test:`, `refactor:`, `build:` and `ci:` make no
  release. `.github/workflows/pr-title.yml` checks the title of every pull request.
- **worca names its pull requests `worca: …`.** Rename the title to a Conventional Commit before merging.
- **Merge with Squash and merge**, so the PR title becomes the commit message on `main`. Do not merge feature branches
  into `main` locally with `git merge`.
- **The release PR:** `.github/workflows/release-please.yml` keeps a release pull request "chore(main): release X.Y.Z"
  open. It bumps the version in `package.json` / `package-lock.json` and writes the `CHANGELOG.md` entry. Merging it
  creates the tag `vX.Y.Z` and the GitHub Release; the footer version comes from `package.json`. Do not bump the
  version, edit `CHANGELOG.md` or tag a release by hand.
- **CHANGELOG gate:** `npm test` includes `tests/changelog.test.js`, which fails whenever `CHANGELOG.md` has no section
  for the version in `package.json`.

One-time repository settings:

- Settings › Actions › General › Workflow permissions: "Read and write permissions" and
  "Allow GitHub Actions to create and approve pull requests".
- Settings › General › Pull Requests: allow squash merging, with the default commit message "Pull request title".

Configuration: `release-please-config.json` and `.release-please-manifest.json` (the last released version).

The footer shows `v<version> · <commit> · <build date>`. Vite injects them at build time (`define`, see
`scripts/buildInfo.mjs`): the version from `package.json`, the short git commit (`dev` when git is not available) and
the UTC date of the build, which is the build date, not the release date. The same line is logged once to the browser
console, and it links to What's new.

## Project layout

```
index.html            layout shell
CHANGELOG.md          release notes (generated by release-please), shown on the What's new page
release-please-config.json     release-please configuration
.release-please-manifest.json  last released version (release-please)
.github/workflows/    release-please.yml (release PR, tag, GitHub Release) and pr-title.yml (Conventional Commit check)
src/main.js           orchestration (state, events, loading)
src/config.js         constants (limits, timeouts, URLs) and COMPANY (footer and Legal notice data)
src/style.css         Tailwind v4 @theme (bluebird-day light palette, font), shared component classes, focus ring, reduced motion, markdown styles
src/data/skiAreas.json  bundled OpenSkiMap ski areas (generated by npm run update-resorts)
src/data/skiAreaProfiles.json  OpenSkiMap statistics per ski area for the resort profile (generated, lazy chunk)
src/lib/              pure logic: dates, geo, weather, decision (hybrid status), matchScore, roadSafety, goldenDay,
                      ranking, summary, osm, scoreHint, compare, debounce, latest, hourlyHint, geolocation,
                      notices (message model) and noticeCenter (message timers)
  skiAreas.js         OpenSkiMap transforms (areas and profiles) and the radius filter, widening 50–400 km
  sizeExcluded.js     ski areas that never count as large (SIZE_EXCLUDED_AREAS), with the reasons
  radius.js           search radius steps, resort counts per step, and what the radius buttons, hint and count line show
  bestWeek.js         the best golden day among the listed resorts and the text of the "Best this week" line
  route.js            hash routes: parseRoute / formatRoute / withStep (#/, #/resorts, #/resort/<id>) and the pages
                      (#/legal, #/privacy, #/changelog) with toPage / backFrom
  flow.js             step rules: resolveRoute (date reset, redirects), missingResort, document title, status text
  buildInfo.js        release version, commit and build date (Vite define) and the footer version line
  changelog.js        CHANGELOG.md helpers: release gate check and What's new heading demotion
  hashNav.js          hash navigator (push / replace, hashchange)
  resortProfile.js    resort profile sentences, facts and fallback text
src/api/              network: http (timeouts, error kinds), geocoding, reverseGeocode, overpass, openMeteo
src/services/         loadResorts (widening rings, Overpass fallback), loadDashboard, buildRows, locationFlow
                      (startup and "Use my location")
  profiles.js         lazy, cached loader for src/data/skiAreaProfiles.json
src/ui/               DOM rendering per region:
  stepNav.js          step bar (Search · Resorts · Resort)
  footer.js           company footer (built once; only the route hrefs change)
  legalPages.js       Legal notice and Privacy page content
  changelogPage.js    What's new page (bundled CHANGELOG.md)
  searchSummary.js    one-line search summary with "Change search"
  resortProfileCard.js  "About <resort>" profile card
  sidebar.js          search-step controls (location, Maximum distance, Today / Tomorrow, date, level) and the Compare button
  decisionCard.js     decision card with score ring, tiles, summary, hourly chart and Details
  hourlyChart.js      hourly 08–17 chart: four panels, level limits, hint, crosshair, table
  resortList.js       ranked resort rows: cards below 1200 px, a column grid from 1200 px
  resortToolbar.js    search radius buttons, Sort by select, count line and the few-resorts hint
  bestWeek.js         the "Best this week" line above the list
  compareModal.js     comparison dialog
  weekTimeline.js     7-day outlook: score trend, day strip, GOLDEN SKI DAY ribbon
  alerts.js           weather alert panel and road-safety banners
  notices.js          inline persistent banners and the corner toasts
  emptyState.js       the "no location yet" panel and texts
  scoreHintCard.js    "Why this score?" hint (rule-based, no network)
  badges.js           status pill, score ring and POWDER ALARM badge
  icons.js            local inline-SVG icon set
  illustrations.js    SVG sunrise mountain scenes, the snowflake mark and the avatar
  palette.js          palette hex values (mirrors @theme) and a WCAG contrast helper
scripts/update-resorts.mjs  downloads OpenSkiMap ski areas and writes skiAreas.json and skiAreaProfiles.json
scripts/buildInfo.mjs  version, git commit and build date for Vite's define (git failure gives "dev")
tests/                Vitest unit tests (+ fixtures)
```

> **Line endings (contributors).** `README.md`, `src/lib/summary.js` and `src/style.css` use CRLF; most other files
> use LF. A scripted search-and-replace with `\n` silently matches nothing in a CRLF file. Check with `file <path>`,
> and in a script normalise `\r\n` to `\n`, replace, write back with `\r\n`, and fail when a search string is missing.

## Data sources

- [OpenSkiMap](https://openskimap.org) ski areas: the primary resort source, bundled as `src/data/skiAreas.json`.
  © OpenStreetMap contributors, ODbL, via OpenSkiMap (this line is also shown in the page footer, with the other
  sources below).
- **English resort names.** OpenSkiMap names are often in the local script. `npm run update-resorts` gives every
  bundled ski area an English / Latin-script `name` (`src/lib/englishName.js`) and keeps the local form as
  `originalName`, which the resort list and the detail heading show in smaller text under the name. The
  first rule that yields a Latin name wins:
  1. an existing Latin part of the name, e.g. `Уязы-Тау (Uyazy-Tau)` → `Uyazy-Tau`;
  2. Cyrillic transliteration (with Ukrainian, Serbian, Macedonian and Bulgarian variants by country) and Greek
     transliteration;
  3. Chinese: a small glossary (`滑雪场` → "Ski Resort") plus pinyin without tones (`pinyin-pro`, a dev dependency
     used only by the script);
  4. Japanese and Korean: the English Wikidata label of the area's `wikidataID` when it is in Latin script, else
     Hepburn romanisation of kana plus a glossary (Japanese) or Revised Romanization of Hangul (Korean);
  5. Persian / Arabic script: a Latin Wikidata label only.

  Transliteration is not a translation: it writes the same name in Latin letters, so `Уязы-Тау` becomes
  `Uyazy-Tau`, not "Uyazy Mountain". Only the glossary words are translated. A name no rule can convert is kept in
  its original script rather than half-guessed. Wikidata labels are cached in `scripts/wikidata-labels.json`
  (committed, so offline runs give the same names); `node scripts/update-resorts.mjs --no-wikidata` uses only that
  cache and makes no Wikidata request, and `--wikidata-cache <file>` reads and writes the cache elsewhere. Resorts
  from the Overpass fallback keep their OpenStreetMap name. At the end the script prints the name coverage (the
  first two lines are for the bundled data; `<n>` stands for the counts of that run):

  ```
  Names: 5094 areas, 1001 shown in English/Latin with the original kept, 13 kept in the original script
  Kept non-Latin by country: CN 9, JP 3, RU 1
  Wikidata: <n> ids needed, <n> labels found (<n> fetched now)
  ```

  Check the "Kept non-Latin by country" line after a refresh: a growing count means names the rules do not cover.
- OpenSkiMap ski-area `statistics` (elevation, runs, lifts): bundled as `src/data/skiAreaProfiles.json` for the resort
  profile, generated offline from the same export.
- [OpenStreetMap](https://www.openstreetmap.org/copyright) via the [Overpass API](https://overpass-api.de/): fallback
  only, when the dataset fails to load or is empty
- [Nominatim](https://nominatim.org/) (OpenStreetMap) reverse geocoding: your device coordinates are sent only on
  **Use my location** (or on startup when the permission was already granted), one request per locate, to name the
  nearest town. Covered by the OpenStreetMap credit in the footer.
- [Open-Meteo](https://open-meteo.com/) forecast and geocoding APIs (no key needed). Footer credit: "Weather data by Open-Meteo.com (CC BY 4.0)".

# Changelog

All notable changes to Snow Seer are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.2.0] - 2026-12-16

### Added

- "Why this score?" hint on the resort detail step: the verdict, safety alerts first, the factors that moved the score with the rule they were judged by, what holds it back, and resort context. Rule-based, based on the forecast and resort data, no AI and no network request.

### Changed

- The ranked resort table fits its columns on desktop screens (#72).

### Fixed

- City search lists every place with the searched name (ski destinations first) instead of loading the first geocoder hit; "St Moritz" and "St. Anton" now find the ski towns (#2).
- Forecasts, verdicts and the hourly chart now use the ski area's mid-mountain elevation instead of the valley-side height at its centre; road warnings stay at valley level, and the decision card shows the forecast elevation (#4).

### Removed

- "Ask SnowSure" AI explanation card, its API client and the `VITE_SNOWSURE_API_KEY` setting.

## [1.1.0] - 2026-12-16

### Added

- English resort names: resorts with a name in another script are shown in Latin letters (an existing Latin part, Cyrillic and Greek transliteration, pinyin, Wikidata labels, Japanese and Korean romanisation), with the original name in smaller text underneath in the resort list, the table and the resort heading.
- Lift and run counts in the resort table (under the name) and on the decision card (#49).

### Changed

- Resort rows are clickable and the browser tab shows the resort name.
- The "Caution" label is now "Maybe".
- Reworked match score.
- SnowSure answers render a restricted set of Markdown only.
- Long text wraps instead of overflowing.
- A forecast request that comes back empty is reported as a failure.
- Singular form for a resort count of one.
- Fixed the date and skier level display.

### Fixed

- Location field: the focus ring follows the rounded field, and the gap above "Use my location" is even (#33).

## [1.0.0] - 2026-12-16

### Added

- Hourly ski-day chart for the selected resort.
- Nearest real resorts instead of sample data.
- Three-step flow with hash routes, so every step can be shared as a link.
- Resort profile.
- OpenSkiMap links and ski-area stats.
- Company footer with Legal notice, Privacy and a What's new view showing the release version.

### Changed

- De-duplicated notices with per-error location feedback.
- No default location: nothing loads until you search or share your location.

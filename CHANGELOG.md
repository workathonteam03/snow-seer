# Changelog

All notable changes to Snow Seer are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Lift and run counts in the resort table (under the name) and on the decision card (#49).

### Fixed

- Forecasts, verdicts and the hourly chart now use the ski area's mid-mountain elevation instead of the valley-side height at its centre; road warnings stay at valley level, and the decision card shows the forecast elevation (#4).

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

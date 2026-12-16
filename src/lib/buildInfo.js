// Release version, short commit and build date, injected by Vite's `define` (see vite.config.js and
// scripts/buildInfo.mjs). The `typeof` guards keep the module importable without the define.

/* global __APP_VERSION__, __APP_COMMIT__, __BUILD_DATE__ */
export const BUILD_INFO = Object.freeze({
  version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0',
  commit: typeof __APP_COMMIT__ !== 'undefined' ? __APP_COMMIT__ : 'dev',
  date: typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : '',
});

/** `v1.0.0 · abc1234 · 2026-12-16`; an empty date is dropped and a missing commit shows `dev`. */
export function formatVersion({ version, commit, date }) {
  return [`v${version}`, commit || 'dev', date].filter(Boolean).join(' \u00B7 ');
}

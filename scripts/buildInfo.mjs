// Build-time release info for Vite's `define`: package version, short git commit and UTC build date.
// Every dependency is injected, so tests need neither git nor the file system.

const COMMIT_RE = /^[0-9a-f]{4,40}$/;

function readCommit(runGit) {
  try {
    const output = runGit();
    const commit = typeof output === 'string' ? output.trim() : '';
    return COMMIT_RE.test(commit) ? commit : 'dev';
  } catch {
    return 'dev';
  }
}

/** `{ version, commit, date }`; the commit is `dev` when git fails or gives anything but a hex hash. */
export function resolveBuildInfo({ readPackageJson, runGit, now }) {
  return {
    version: readPackageJson().version,
    commit: readCommit(runGit),
    date: now().toISOString().slice(0, 10),
  };
}

/** The `define` entries Vite replaces in the browser code (`src/lib/buildInfo.js`). */
export function viteDefines({ version, commit, date }) {
  return {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit),
    __BUILD_DATE__: JSON.stringify(date),
  };
}

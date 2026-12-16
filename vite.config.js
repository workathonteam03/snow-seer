import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveBuildInfo, viteDefines } from './scripts/buildInfo.mjs';

const port = Number(process.env.PORT) || 5173;
// When PORT is provided (e.g. by worca) a busy port must fail loudly instead of
// silently moving to another one.
const strictPort = Boolean(process.env.PORT);

// Version, short commit and build date shown in the footer; the commit is `dev` without git.
const buildInfo = resolveBuildInfo({
  readPackageJson: () => JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')),
  // Run in the project folder, not process.cwd(): a build started elsewhere must not stamp another repo's commit.
  runGit: () =>
    execSync('git rev-parse --short HEAD', {
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString(),
  now: () => new Date(),
});

export default defineConfig({
  plugins: [tailwindcss()],
  define: viteDefines(buildInfo),
  server: { port, strictPort },
  preview: { port, strictPort },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});

---
name: railway-railpack-hosting
description: Read before changing how snow-seer is served in production (404s, headers, caching, Caddyfile, Staticfile).
updated: 2026-12-16T15:45:04.392Z
author: Pavlov Andrey
---

- The repo has no server config, but production does have one. Railway service `web` builds with **Railpack** (Builder: RAILPACK). Railpack detects a Vite SPA, runs `npm run build`, and serves `/app/dist` with **Caddy** using a Caddyfile it generates from `railwayapp/railpack` `core/providers/node/Caddyfile.template`. The build log shows `mkfile /Caddyfile`. Railpack's own docs, its source, and the Railway MCP (`get_service_config`, `get_logs` with log_type `build`) are the ground truth. `curl` of the live site alone will not tell you where a header or fallback comes from.
- The template ends with `try_files {path} {path}.html {path}/index.html{{if .IndexFallback}} /index.html{{end}}`. For Node SPAs, `IndexFallback` defaults to true. A root file named `Staticfile` (YAML) with `index_fallback: false` turns it off, so unknown paths return 404 (Railpack v0.29.0+).
- A `Staticfile` does NOT switch the app to the static-file provider: `NodeProvider` comes before `StaticfileProvider` in detection order. Never put `root:` in it.
- A root `Caddyfile` replaces the template completely. Railpack still renders it as a Go template with `.DIST_DIR` and `.IndexFallback`. A hand-written Caddyfile with a bare `try_files ... /index.html` silently brings the fallback back and ignores the Staticfile. Keep the `{{if .IndexFallback}}` form. Literal `{{` in it is template syntax.
- The default template already sets `respond /health 200`, `X-Content-Type-Options nosniff`, `-Server`, `hide .git` / `hide .env*`, and gzip+zstd. A custom Caddyfile (for example for issue #31's headers) must keep these.
- The app uses hash routes only, so the server never needs an `index.html` fallback.

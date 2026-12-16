---
name: readme-crlf-test
description: Read when tests/docs.test.js "keeps CRLF line endings" fails, or before editing README.md.
paths: README.md, tests/docs.test.js
updated: 2026-12-16T14:31:36.581Z
author: Pavlov Andrey
---

- `tests/docs.test.js` expects README.md to use CRLF, but the committed README.md is LF (seen 2026-12-16 at 99e2d13). The test therefore fails on a clean checkout, before any change.
- To confirm it is not your edit: `git cat-file blob HEAD:README.md | grep -c $'\r'` prints 0.

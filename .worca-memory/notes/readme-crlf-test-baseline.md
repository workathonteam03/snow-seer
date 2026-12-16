---
name: readme-crlf-test-baseline
description: Read before running the full test suite or editing README.md: one docs test fails on a clean checkout.
paths: README.md, tests/docs.test.js
updated: 2026-12-16T14:36:56.941Z
author: Pavlov Andrey
---

- `tests/docs.test.js` › `keeps CRLF line endings` requires CRLF in `README.md`, but README is committed with LF line endings (`git ls-files --eol README.md` → `i/lf w/lf`; there is no `.gitattributes`). It fails on a clean checkout (seen at cacaf56, fca8452 and 9764c08). A full `npm test` therefore shows this one failure before any change is made.
- Treat it as pre-existing. Do not convert README's line endings in an unrelated PR; that rewrites every line of the diff. Keep README edits in LF, and report the failure in the PR as pre-existing.

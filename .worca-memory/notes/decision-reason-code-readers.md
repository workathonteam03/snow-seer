---
name: decision-reason-code-readers
description: Read before adding or renaming a reason or alert code in src/lib/decision.js; lists the tables that silently drop unknown codes.
paths: src/lib/decision.js, src/lib/summary.js, src/lib/scoreHint.js
updated: 2026-12-16T14:55:43.334Z
author: Pavlov Andrey
---

- `src/lib/summary.js`: a new code needs an entry in `PHRASES` **and** in `ORDER`. `summarizeDecision` filters through `ORDER`, so a phrase missing there is dropped without an error. A NO-GO with no matching phrase falls back to "Conditions are dangerous or very unpleasant."
- `src/lib/scoreHint.js`: `holdBackLines` shows only codes listed in `VETO_CODES`, `CAP_CODES` or `AS_IS_CODES`, and skips any other code without an error. Its `snowText` repeats the depth thresholds itself. If a depth rule changes in decision.js, change it there too, or the hint's I1 boundary test (`CASES` in tests/scoreHint.test.js) will disagree with the decision. A hint test that reads the snow factor text needs a fixture without fresh snow: with fresh snow on a bare base the factor is near neutral and is not among the factors shown (text is undefined).
- In `tests/decision.test.js`, the invariant test treats only codes in `VETOES` as safety vetoes. Every other NO-GO must have `NOT_WORTH_IT` as its first reason, so a new non-safety NO-GO code has to be allowed there.
- Every alert appears in the role=alert "Severe weather alerts" panel on the Resorts list (`collectAlerts` → `main.js`). A non-weather rule that raises an alert would therefore flood that panel across the list.
- Most other readers are keyed by status, severity or level and need no change: badges, goldenDay, ranking, weekTimeline and alerts.js.

---
name: dispatch-run-matching
description: Board dispatch passes - how to find the worca run of an issue; matching by the "Issue #n" title alone misses runs.
updated: 2026-12-16T14:20:27.006Z
author: Pavlov Andrey
---

- A run queued with `--title "Issue #<n>: …" --at …` can show up in `worca runs list` under a rewritten short title (seen 2026-12-16, e.g. "Refresh Stale Forecast Bug Fix"). Its branch stays `worca-cc/issue-<n>-…`. Match runs to issues by title OR branch, otherwise active runs are not counted and a duplicate can be started.
- A run that has just started can still have `branch: null`; it then still carries the `Issue #<n>:` title.
- The id printed by `--at` ("Scheduled <id>") is the schedule id, not the run id. The run gets a new id, so the id in the issue comment "Queued worca run <id>" will not be found in `runs list`.

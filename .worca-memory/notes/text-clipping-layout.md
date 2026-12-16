---
name: text-clipping-layout
description: Read before fixing or testing text that overflows or gets clipped in a UI box (banner, card, flex row) in snow-seer.
paths: src/ui/**, tests/uiCards.test.js, tests/layout.test.js
updated: 2026-12-16T14:24:20.233Z
author: Pavlov Andrey
---

- Use `wrap-anywhere` (`overflow-wrap: anywhere`), not `break-words`. This is the project convention (sidebar.js, table.js, decision banner).
  - `break-word` does not lower an element's min-content width.
  - So a long unbroken word still overflows inside a `flex` row, where a bare text node is a `min-width:auto` flex item, and inside a `w-fit` box.
  - `overflow-wrap` is inherited, so one class on the wrapping backing covers every line in it.
- The bundled data has real long unbroken names. For example, "Tianhengshanbingxueyundongdashijie" (34 chars, id `f87e1c0bcefc70bc17f47b27f4ea4a34f10955b5`) is about 367 px at `text-2xl`, and at 320 px the box is only about 232 px wide. Use it as a fixture.
- Vitest UI tests run in jsdom, which has no layout. They can only pin classes and structure. To see real clipping:
  - render the real component with the real `src/style.css` in a Vite-served harness page (copy the repo to scratch, then `npm install`);
  - drive the system Chrome with puppeteer-core at 320 px;
  - compare `scrollWidth`/`scrollHeight` with `clientWidth`/`clientHeight`.
- There is no browser test dependency in the repo, so this check stays out of the committed tests.

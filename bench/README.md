# Benchmark

Compares this table (`looptable`) with TanStack Table v9 and TanStack Virtual
(`tanstack`) in real Chromium, Firefox and WebKit, driven by Playwright.

```sh
pnpm exec playwright install chromium firefox webkit   # once
pnpm bench                                             # everything, about 10 minutes
pnpm bench --browsers chromium --rows 1000000 --runs 3
```

The report is printed and saved to `results/latest.txt`, with the raw numbers
in `results/latest.json`. To look at the page yourself, run `pnpm bench:dev` and
open `/?impl=tanstack&rows=1000000`, then call `await bench.mount()` in the
console. That page uses React's development build, so don't time it.

## The setup

Both tables show the same thing: 40 columns of 120 px, rows of 32 px, a 36 px
sticky header, about 200 px rendered beyond the viewport on every side, and the
same text in every cell, in a 1280 × 800 viewport at 1× pixel ratio. Both are
built for production.

The TanStack table follows TanStack's `virtualized-rows` and
`virtualized-columns` examples, with three changes that make it faster than
those examples:

- Rows have a fixed height and aren't measured.
- Rows are memoized, so scrolling renders only the rows that come into view,
  as this table does.
- `getItemKey` keeps its identity between renders. TanStack's guide passes a
  new function each render, which makes TanStack Virtual recompute the
  position of every row on every render.

TanStack Table needs the rows as objects; they are built before
mounting, and neither the mount time nor the heap counts them.

Every case runs in a new browser.

## Scenarios

| Scenario       | What it does                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------ |
| mount          | Renders the table, until the viewport is covered.                                                |
| reach          | Scrolls to the last row.                                                                         |
| fling          | Scrolls down 2,400 px per frame for 120 frames, like a fast trackpad fling.                      |
| drag           | Sets `scrollTop` from top to bottom in 120 frames, like dragging the scrollbar.                  |
| horizontal     | Scrolls across all columns, 80 px per frame.                                                     |
| jump           | Calls each table's scroll-to-row method for 40 random rows.                                      |
| wheel          | Sends 60 wheel events of 200 px, one about every frame.                                          |
| gesture        | Chromium only. Scrolls 12,000 px at 6,000 px/s with Chromium's own synthesized trackpad gesture. |
| gesture + jank | The same, with the main thread blocked for 60 ms every 150 ms, as by a busy app.                 |

The driven scenarios (fling, drag, horizontal, jump) give each input between
two frames, as a user's input would arrive, so it shows in the next frame.

## Metrics

- **mount**: ms from `render()` to the first frame with the viewport covered.
- **JS heap after mount**: Chromium only. Heap after garbage collection, less
  the heap before mounting.
- **last row reachable**: whether scrolling to the last row shows it. Browsers
  cap how tall an element can be: about 33.5 million px in Chromium, and less
  in Firefox. A table taller than that can't scroll to its end natively; this
  table pages its scroll area to get past the cap.
- **work p50 / p95 / max**: main-thread ms per frame, from the frame's first
  scroll event or animation-frame callback to just before paint, plus the
  input handler that caused it. Work done after paint, such as React's passive
  effects, isn't included, but it delays the next frame, which counts as a
  dropped frame.
- **dropped frames**: frames the display could have shown but didn't get,
  judged against the frame interval measured while idle.
- **blank / stale frames**: frames, as the page sees them just before paint,
  with more than 0.2% of the area below the header not covered by a cell
  (blank), or with rows more than 1 px from where they belong for the scroll
  position (stale).
- **missed jumps**: jumps after which the target row wasn't at the top within
  10 frames. For the others, how many frames it took.
- **painted blank frames**: frames, as the compositor drew them, with more
  than 0.2% of the area below the header blank.

## How frames are checked

`src/frames.ts` runs a check in every frame after the scroll events,
animation-frame callbacks, React's commits and layout, and before paint, by
resizing a hidden element every frame and observing it with a
`ResizeObserver`. `src/measure.ts` then compares where the rows and cells are
with where they should be. It reads only the DOM, and both tables mark rows
and cells with `data-bench-row` and `data-bench-column`, so the check is the
same for both.

That check runs on the main thread, so it only sees frames the main thread
takes part in. When the main thread is busy, Chromium's compositor keeps
scrolling and drawing frames without it, and those frames can show areas no
row has been rendered for yet. To see those, the gesture scenarios record a
Chromium trace with a screenshot of every frame drawn. The scroller's
background is magenta, so magenta in a screenshot is area with no rows.

## Limits

- Headless browsers handle wheel events on the main thread, so `wheel` can't
  show the compositor getting ahead. `gesture` can, but only in Chromium.
- Timings vary from run to run and between machines. Compare the two tables
  within one report, and use `--runs 3` (medians) before relying on small
  differences.
- The gesture scenarios run while tracing, which slows the browser down, so the
  report shows only what was drawn for them.

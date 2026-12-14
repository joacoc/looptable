import type { Axis } from './axis'

/** A range of item indexes. `start` is included and `end` is not. */
export interface IndexRange {
  start: number
  end: number
}

export interface RenderRangeOptions {
  /** Scroll position along the axis, in px. */
  scroll: number
  /** Visible size along the axis, in px. */
  viewport: number
  /**
   * Extra px to render before and after the viewport, so that a scroll of up
   * to this distance shows rows that are already rendered.
   */
  overscan: number
}

/**
 * The items to render: every item that overlaps the viewport, extended by
 * `overscan` px on each side.
 *
 * The result changes only when an item enters or leaves that extended area, so
 * callers can compare ranges and skip rendering while the user scrolls within
 * the rows that are already there.
 *
 * Simplified from Pierre's `createWindowFromScrollPosition` (@pierre/diffs,
 * Apache-2.0); see NOTICE.
 */
export function renderRange(
  axis: Axis,
  { scroll, viewport, overscan }: RenderRangeOptions,
): IndexRange {
  if (axis.count === 0) return { start: 0, end: 0 }

  const from = Math.max(scroll - overscan, 0)
  const to = Math.min(scroll + viewport + overscan, axis.size)

  const start = axis.indexAt(from)
  // `indexAt(to)` is the item containing `to`. If it starts exactly at `to`,
  // it lies just outside the area and is left out.
  const last = axis.indexAt(to)
  const end = axis.start(last) < to ? last + 1 : last

  return { start, end: Math.max(end, start) }
}

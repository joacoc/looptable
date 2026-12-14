import { COLUMN_WIDTH, HEADER_HEIGHT, ROW_HEIGHT } from './data'
import type { GridHandle } from './grid'

export interface FrameCheck {
  /** Fraction of the area below the header that no cell covers. */
  blank: number
  /** px between where the rows are drawn and where they belong. */
  stale: number
}

/**
 * Checks what the table shows right now, the same way for every
 * implementation:
 *
 * - blank: how much of the area below the header has no row over it, times
 *   how much of the row in the middle has no cell over it.
 * - stale: rows are where they belong when the first one on screen, row i,
 *   sits at i * ROW_HEIGHT - scroll px from the top of that area; likewise for
 *   the first cell and the horizontal scroll. A table whose JavaScript hasn't
 *   caught up with the scroll position draws its rows somewhere else, or
 *   (with position: sticky) pins them.
 */
export function checkFrame(grid: GridHandle | null): FrameCheck {
  if (!grid) return { blank: 1, stale: 0 }
  const scroller = grid.scroller
  const box = scroller.getBoundingClientRect()
  const top = box.top + headerOffsetIn(scroller)
  const bottom = box.top + scroller.clientHeight
  const left = box.left
  const right = box.left + scroller.clientWidth
  const middle = (top + bottom) / 2

  const covered: Array<[number, number]> = []
  let first: { index: number; top: number } | null = null
  let middleRow: HTMLElement | null = null
  for (const row of scroller.querySelectorAll<HTMLElement>(
    '[data-bench-row]',
  )) {
    const rect = row.getBoundingClientRect()
    const from = Math.max(rect.top, top)
    const to = Math.min(rect.bottom, bottom)
    if (to <= from) continue
    covered.push([from, to])
    if (!first || rect.top < first.top) {
      first = { index: Number(row.dataset.benchRow), top: rect.top }
    }
    if (rect.top <= middle && middle < rect.bottom) middleRow = row
  }

  const coveredCells: Array<[number, number]> = []
  let firstCell: { index: number; left: number } | null = null
  for (const cell of middleRow?.querySelectorAll<HTMLElement>(
    '[data-bench-column]',
  ) ?? []) {
    const rect = cell.getBoundingClientRect()
    const from = Math.max(rect.left, left)
    const to = Math.min(rect.right, right)
    if (to <= from) continue
    coveredCells.push([from, to])
    if (!firstCell || rect.left < firstCell.left) {
      firstCell = { index: Number(cell.dataset.benchColumn), left: rect.left }
    }
  }

  const coverage =
    (unionLength(covered) / (bottom - top)) *
    (unionLength(coveredCells) / (right - left))
  const staleY = first
    ? first.index * ROW_HEIGHT - (first.top - top) - grid.logicalScrollTop()
    : 0
  const staleX = firstCell
    ? firstCell.index * COLUMN_WIDTH -
      (firstCell.left - left) -
      scroller.scrollLeft
    : 0
  return {
    blank: Math.max(1 - coverage, 0),
    stale: Math.max(Math.abs(staleY), Math.abs(staleX)),
  }
}

/** The last row with any part below the header. */
export function lastVisibleRow(grid: GridHandle): number {
  const scroller = grid.scroller
  const box = scroller.getBoundingClientRect()
  const top = box.top + headerOffsetIn(scroller)
  const bottom = box.top + scroller.clientHeight
  let last = -1
  for (const row of scroller.querySelectorAll<HTMLElement>(
    '[data-bench-row]',
  )) {
    const rect = row.getBoundingClientRect()
    if (rect.bottom > top && rect.top < bottom) {
      last = Math.max(last, Number(row.dataset.benchRow))
    }
  }
  return last
}

/** Whether row `index` is at the top of the area below the header. */
export function rowIsAtTop(grid: GridHandle, index: number): boolean {
  const row = grid.scroller.querySelector(`[data-bench-row="${index}"]`)
  if (!row) return false
  const top =
    grid.scroller.getBoundingClientRect().top + headerOffsetIn(grid.scroller)
  return Math.abs(row.getBoundingClientRect().top - top) <= 1
}

/**
 * Headers inside the scroller (sticky) cover the top `HEADER_HEIGHT` px of it;
 * detached headers sit above the scroller, so the body starts at its top edge.
 */
function headerOffsetIn(scroller: HTMLElement): number {
  return scroller.querySelector('.bench-header') ? HEADER_HEIGHT : 0
}

/** Total length covered by possibly overlapping intervals. */
function unionLength(intervals: Array<[number, number]>): number {
  intervals.sort((a, b) => a[0] - b[0])
  let length = 0
  let end = -Infinity
  for (const [from, to] of intervals) {
    if (to <= end) continue
    length += to - Math.max(from, end)
    end = to
  }
  return length
}

/**
 * An axis is one direction of the grid: the rows (vertical) or the columns
 * (horizontal). It answers two questions without touching the DOM:
 *
 *   - Where does item `i` start?            `axis.start(i)`
 *   - Which item is at pixel `position`?    `axis.indexAt(position)`
 *
 * Rows all have the same height, so their axis is plain arithmetic. Columns
 * each have their own width, so their axis keeps running totals and searches
 * them.
 */
export interface Axis {
  /** Number of items. */
  readonly count: number
  /** Sum of all item sizes, in px. */
  readonly size: number
  /**
   * Position of the start of item `index`, in px. `start(count)` is `size`.
   * Indexes outside `[0, count]` are clamped.
   */
  start: (index: number) => number
  /**
   * The item that contains `position`. Positions before the first item or past
   * the last one return the first or last item. Returns 0 when there are no
   * items.
   */
  indexAt: (position: number) => number
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

/** An axis where every item has the same size, such as table rows. */
export function fixedSizeAxis(count: number, itemSize: number): Axis {
  if (!(itemSize > 0)) {
    throw new RangeError(`itemSize must be greater than 0, got ${itemSize}`)
  }
  return {
    count,
    size: count * itemSize,
    start: (index) => clamp(index, 0, count) * itemSize,
    indexAt: (position) =>
      count === 0 ? 0 : clamp(Math.floor(position / itemSize), 0, count - 1),
  }
}

/**
 * An axis where each item has its own size, such as table columns. Building it
 * is O(n). `start` is O(1) and `indexAt` is O(log n).
 */
export function variableSizeAxis(sizes: ArrayLike<number>): Axis {
  const count = sizes.length
  // starts[i] is the position where item i begins; starts[count] is the end.
  const starts = new Float64Array(count + 1)
  for (let i = 0; i < count; i++) starts[i + 1] = starts[i] + sizes[i]

  return {
    count,
    size: starts[count],
    start: (index) => starts[clamp(index, 0, count)],
    indexAt(position) {
      if (count === 0) return 0
      // Binary search for the last item that starts at or before `position`.
      let low = 0
      let high = count - 1
      while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (starts[middle] <= position) low = middle
        else high = middle - 1
      }
      return low
    },
  }
}

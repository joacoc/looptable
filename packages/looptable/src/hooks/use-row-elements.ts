import * as React from 'react'

export type RenderRow = (rowIndex: number) => React.ReactNode

export interface PooledRow {
  index: number
  slot: number
  element: React.ReactNode
}

/**
 * The elements for rows `start` to `end`, keeping the element made for each
 * row while it stays in view, and recycling slot keys from rows that leave in
 * the same render.
 *
 * - On slow scrolls, unchanged rows keep both their slot key and their cached
 *   element, so React skips re-rendering them (scrolling by one row renders
 *   one row).
 * - On fast scrolls and jumps, departing rows hand their slot keys (in order)
 *   to arriving rows, so React reuses the mounted row and cell DOM nodes in
 *   place instead of destroying and recreating hundreds of nodes per frame.
 *   Rows that need fresh component state can still set a `key` on `<TableRow>`.
 *
 * The cached elements are dropped when `renderKey` or `dataKey` changes.
 * For `count`, pass the render function as `renderKey` (wrap in `useCallback`
 * with the data as a dependency). For `items`, pass the render function as
 * `renderKey` and the `items` array as `dataKey` so a hoisted render function
 * automatically invalidates when `items` changes.
 */
export function useRowElements(
  render: RenderRow,
  renderKey: unknown,
  dataKey: unknown,
  start: number,
  end: number,
): PooledRow[] {
  const cache = React.useRef({
    renderKey,
    dataKey,
    rows: new Map<number, React.ReactNode>(),
    slots: new Map<number, number>(),
    nextSlot: 0,
  })
  if (
    cache.current.renderKey !== renderKey ||
    cache.current.dataKey !== dataKey
  ) {
    cache.current.renderKey = renderKey
    cache.current.dataKey = dataKey
    cache.current.rows = new Map()
  }
  const { rows: kept, slots } = cache.current

  if (start >= end) {
    kept.clear()
    slots.clear()
    cache.current.nextSlot = 0
    return []
  }

  for (const index of kept.keys()) {
    if (index < start || index >= end) kept.delete(index)
  }

  // Collect slot keys freed on this render so React can reuse their mounted
  // DOM nodes for arriving rows in the same commit.
  const freed: number[] = []
  for (const [index, slot] of slots) {
    if (index < start || index >= end) {
      slots.delete(index)
      freed.push(slot)
    }
  }

  let freedIndex = 0
  const elements: PooledRow[] = []
  for (let index = start; index < end; index++) {
    let slot = slots.get(index)
    if (slot === undefined) {
      slot =
        freedIndex < freed.length
          ? freed[freedIndex++]
          : cache.current.nextSlot++
      slots.set(index, slot)
    }
    if (!kept.has(index)) kept.set(index, render(index))
    elements.push({ index, slot, element: kept.get(index) })
  }
  return elements
}

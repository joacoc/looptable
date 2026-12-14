import * as React from 'react'

/**
 * Columns are declared by the `<TableHead>` elements in the header row,
 * through their `width`, `minWidth`, `maxWidth` and `resizable` props. This
 * file turns those props, and any width the user has dragged a column to,
 * into the resolved columns the table renders.
 */

/** The column props of `<TableHead>`. */
export interface ColumnSpec {
  /** Fixed width in px. When omitted, the column flexes to fill remaining space. */
  width?: number
  /** Flex weight when `width` is omitted. Default 1. */
  flex?: number
  /** Narrowest the column can be (or be dragged to), in px. Default 48. */
  minWidth?: number
  /** Widest the column can be (or be dragged to), in px. Default 1200. */
  maxWidth?: number
  /** Whether the user can drag the column's right edge. Default: the table's `resizableColumns`. */
  resizable?: boolean
}

export interface Column {
  index: number
  /** Current width in px, within `minWidth` and `maxWidth`. */
  width: number
  minWidth: number
  maxWidth: number
  resizable: boolean
}

export const DEFAULT_COLUMN_WIDTH = 140
export const DEFAULT_MIN_COLUMN_WIDTH = 48
export const DEFAULT_MAX_COLUMN_WIDTH = 1200

/** Widths the user dragged columns to, by column index. */
export type ResizedWidths = Readonly<Record<number, number>>

export function resolveColumn(
  spec: ColumnSpec,
  index: number,
  resizedWidth: number | undefined,
  resizableByDefault: boolean,
): Column {
  const minWidth = spec.minWidth ?? DEFAULT_MIN_COLUMN_WIDTH
  const maxWidth = spec.maxWidth ?? DEFAULT_MAX_COLUMN_WIDTH
  const width = resizedWidth ?? spec.width ?? DEFAULT_COLUMN_WIDTH
  return {
    index,
    width: Math.min(Math.max(width, minWidth), maxWidth),
    minWidth,
    maxWidth,
    resizable: spec.resizable ?? resizableByDefault,
  }
}

/**
 * Resolves all columns for the current viewport width. Columns with an
 * explicit `width` (or a user-dragged width) keep their exact pixel width;
 * unsized columns flex proportionally (by `flex`, default 1) to fill any
 * remaining space, clamped to `[minWidth ?? 140, maxWidth]`.
 */
export function resolveColumns(
  specs: readonly ColumnSpec[],
  resizedWidths: ResizedWidths,
  resizableByDefault: boolean,
  viewportWidth: number,
): Column[] {
  const columns = specs.map((spec, index) =>
    resolveColumn(spec, index, resizedWidths[index], resizableByDefault),
  )

  if (viewportWidth <= 0) return columns

  interface FlexEntry {
    index: number
    weight: number
    floor: number
    ceil: number
  }

  let fixedTotal = 0
  const flexEntries: FlexEntry[] = []

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]
    const col = columns[i]
    if (resizedWidths[i] !== undefined || spec.width !== undefined) {
      fixedTotal += col.width
    } else {
      const floor = Math.min(spec.minWidth ?? DEFAULT_COLUMN_WIDTH, col.maxWidth)
      const weight = Math.max(spec.flex ?? 1, 0)
      if (weight === 0) {
        col.width = floor
        fixedTotal += floor
      } else {
        flexEntries.push({ index: i, weight, floor, ceil: col.maxWidth })
      }
    }
  }

  if (flexEntries.length === 0) return columns

  let remaining = Math.max(viewportWidth - fixedTotal, 0)
  let active = flexEntries

  while (active.length > 0) {
    const totalWeight = active.reduce((sum, entry) => sum + entry.weight, 0)
    const nextActive: FlexEntry[] = []
    let frozeAny = false

    for (const entry of active) {
      const share = (remaining * entry.weight) / totalWeight
      if (share < entry.floor) {
        columns[entry.index].width = entry.floor
        remaining = Math.max(remaining - entry.floor, 0)
        frozeAny = true
      } else if (share > entry.ceil) {
        columns[entry.index].width = entry.ceil
        remaining = Math.max(remaining - entry.ceil, 0)
        frozeAny = true
      } else {
        nextActive.push(entry)
      }
    }

    if (!frozeAny) {
      let used = 0
      for (const entry of active) {
        const floored = Math.floor((remaining * entry.weight) / totalWeight)
        columns[entry.index].width = floored
        used += floored
      }
      // Distribute integer rounding remainder (at most 1px per column) so the
      // total matches `viewportWidth` without a gap or 1px horizontal scroll.
      let extra = Math.round(remaining) - used
      for (const entry of active) {
        if (extra <= 0) break
        if (columns[entry.index].width < entry.ceil) {
          columns[entry.index].width += 1
          extra -= 1
        }
      }
      break
    }

    active = nextActive
  }

  return columns
}

/**
 * Reads the column props from a header cell element. The element can be a
 * `<TableHead>` or any component that takes the same props.
 */
export function readColumnSpec(node: React.ReactNode): ColumnSpec {
  if (!React.isValidElement(node)) return {}
  const { width, flex, minWidth, maxWidth, resizable } =
    node.props as ColumnSpec
  return { width, flex, minWidth, maxWidth, resizable }
}

export function sameColumnSpecs(
  a: readonly ColumnSpec[],
  b: readonly ColumnSpec[],
) {
  return (
    a.length === b.length &&
    a.every(
      (spec, i) =>
        spec.width === b[i].width &&
        spec.flex === b[i].flex &&
        spec.minWidth === b[i].minWidth &&
        spec.maxWidth === b[i].maxWidth &&
        spec.resizable === b[i].resizable,
    )
  )
}

/**
 * Starts dragging a column's right edge, from the resize handle's
 * pointerdown. Until the pointer is released, calls `resize` with the new
 * width, kept within the column's `minWidth` and `maxWidth`.
 */
export function startColumnResize(
  event: React.PointerEvent<HTMLElement>,
  column: Column,
  resize: (index: number, width: number) => void,
) {
  event.preventDefault()
  // Don't let the table treat this as a click on a cell.
  event.stopPropagation()

  const handle = event.currentTarget
  const startX = event.clientX
  // Keeps the pointer events coming to the handle while the pointer moves
  // past it. Missing in some test environments.
  handle.setPointerCapture?.(event.pointerId)

  const root = handle.ownerDocument.documentElement
  const prevCursor = root.style.cursor
  const prevUserSelect = root.style.userSelect
  root.style.cursor = 'col-resize'
  root.style.userSelect = 'none'

  const controller = new AbortController()
  const onMove = (move: PointerEvent) => {
    const width = column.width + move.clientX - startX
    resize(
      column.index,
      Math.min(Math.max(width, column.minWidth), column.maxWidth),
    )
  }
  const onEnd = () => {
    controller.abort()
    root.style.cursor = prevCursor
    root.style.userSelect = prevUserSelect
  }
  handle.addEventListener('pointermove', onMove, { signal: controller.signal })
  handle.addEventListener('pointerup', onEnd, { signal: controller.signal })
  handle.addEventListener('pointercancel', onEnd, { signal: controller.signal })
}

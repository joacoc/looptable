import * as React from 'react'
import type { IndexRange } from './virtual-scroll/render-range'
import type { Column, ColumnSpec } from './columns'

/**
 * What `<Table>` shares with its parts. Each piece that changes on its own
 * has its own context, so a change re-renders only the parts that use it.
 * In particular, scrolling down changes only `VisibleRowsContext`, which
 * `<TableBody>` reads and the rows don't.
 */

export interface TableContextValue {
  headerHeight: number
  /** Total width of all columns, in px. */
  contentWidth: number
  /** True when `<TableBody>` renders `.lt-scroller` directly. */
  bodyOwnsScroller: boolean
  scrollerRef: React.RefObject<HTMLDivElement | null>
  scrollerStyle: React.CSSProperties
  contentRef: React.RefObject<HTMLDivElement | null>
  spacerRef: React.RefObject<HTMLDivElement | null>
  horizontalSpacerRef: React.RefObject<HTMLDivElement | null>
  blockRef: React.RefObject<HTMLDivElement | null>
  /** Called by the header row with the props of its `<TableHead>`s. */
  declareColumns: (specs: readonly ColumnSpec[]) => void
  /** Called by `<TableBody>`. */
  setRowCount: (count: number) => void
  /** Called by `<TableHeader>` when mounted inline inside `.lt-scroller`. */
  setInlineHeader: (mounted: boolean) => void
  resizeColumn: (index: number, width: number) => void
}

export const TableContext = React.createContext<TableContextValue | null>(null)

/** All columns. Changes when columns are declared or resized. */
export const ColumnsContext = React.createContext<readonly Column[]>([])

/** The column of the `<TableHead>` or `<TableCell>` being rendered. */
export const ColumnContext = React.createContext<Column | null>(null)

/** Whether a `<TableRow>` is in the header or the body. */
export const SectionContext = React.createContext<'header' | 'body'>('body')

/** True when `<TableHeader>` is mounted outside `.lt-scroller`'s vertical scroll flow. */
export const DetachedHeaderContext = React.createContext(false)

/** The index of the body row being rendered; -1 outside the body. */
export const RowIndexContext = React.createContext(-1)

const EMPTY_RANGE: IndexRange = { start: 0, end: 0 }

/** The body rows to render. Read by `<TableBody>`. */
export const VisibleRowsContext = React.createContext(EMPTY_RANGE)

/** The columns to render in each body row. Read by the rows. */
export const VisibleColumnsContext = React.createContext(EMPTY_RANGE)

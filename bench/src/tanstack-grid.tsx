import * as React from 'react'
import {
  FlexRender,
  columnSizingFeature,
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import type { Row } from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { VirtualItem } from '@tanstack/react-virtual'
import {
  COLUMNS,
  COLUMN_WIDTH,
  HEADER_HEIGHT,
  OVERSCAN_PX,
  ROW_HEIGHT,
  cellText,
  columnTitle,
} from './data'
import type { GridHandle } from './grid'

/**
 * TanStack Table v9 with TanStack Virtual, virtualizing rows and columns as
 * TanStack's `virtualized-rows` and `virtualized-columns` examples do, with
 * choices that make it faster than those examples:
 *
 * - Rows have a fixed height, so they aren't measured (no `measureElement`).
 * - Rows are memoized, so scrolling renders only the rows that came into
 *   view, as this package's table does.
 * - `getItemKey` keeps its identity between renders. TanStack's guide passes
 *   a new function each render, which makes every render recompute the
 *   position of every row: slow with a million rows.
 *
 * Only the column sizing feature is registered, for `getSize()`, as
 * TanStack's virtualization guide does.
 */

/** TanStack Table's rows must be objects. */
export interface TanStackRecord {
  index: number
}

const features = tableFeatures({ columnSizingFeature })
type BenchRow = Row<typeof features, TanStackRecord>

const helper = createColumnHelper<typeof features, TanStackRecord>()
// Cells compute their text from the row index, as in the other table.
const columns = helper.columns(
  COLUMNS.map((column) =>
    helper.accessor((row) => cellText(row.index, column), {
      id: String(column),
      header: columnTitle(column),
      size: COLUMN_WIDTH,
    }),
  ),
)

export const TanStackGrid = React.forwardRef<
  GridHandle,
  { data: TanStackRecord[] }
>(function TanStackGrid({ data }, ref) {
  const table = useTable({ features, columns, data })
  const rows = table.getRowModel().rows
  const leafColumns = table.getAllLeafColumns()
  const scrollRef = React.useRef<HTMLDivElement>(null)

  const columnVirtualizer = useVirtualizer({
    count: leafColumns.length,
    estimateSize: (index) => leafColumns[index].getSize(),
    getScrollElement: () => scrollRef.current,
    horizontal: true,
    overscan: Math.ceil(OVERSCAN_PX / COLUMN_WIDTH),
  })
  // TanStack Virtual recomputes every row's position when `getItemKey`
  // changes, so it must keep its identity between renders.
  const getItemKey = React.useCallback(
    (index: number) => rows[index].id,
    [rows],
  )
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    estimateSize: () => ROW_HEIGHT,
    getScrollElement: () => scrollRef.current,
    getItemKey,
    overscan: Math.ceil(OVERSCAN_PX / ROW_HEIGHT),
  })

  React.useImperativeHandle(
    ref,
    () => ({
      get scroller() {
        return scrollRef.current!
      },
      scrollToRow(index) {
        rowVirtualizer.scrollToIndex(index, { align: 'start' })
      },
      logicalScrollTop() {
        return scrollRef.current!.scrollTop
      },
    }),
    [rowVirtualizer],
  )

  const virtualColumns = columnVirtualizer.getVirtualItems()
  const paddingLeft = virtualColumns[0]?.start ?? 0
  const paddingRight =
    columnVirtualizer.getTotalSize() -
    (virtualColumns[virtualColumns.length - 1]?.end ?? 0)
  const headers = table.getHeaderGroups()[0].headers

  return (
    <div
      ref={scrollRef}
      className="tanstack-scroller"
      style={{ height: '100vh', overflow: 'auto', position: 'relative' }}
    >
      <div style={{ width: table.getTotalSize() }}>
        <div
          className="bench-header"
          style={{
            display: 'flex',
            position: 'sticky',
            top: 0,
            zIndex: 1,
            height: HEADER_HEIGHT,
          }}
        >
          <Padding width={paddingLeft} />
          {virtualColumns.map((virtualColumn) => {
            const header = headers[virtualColumn.index]
            return (
              <div
                key={header.id}
                className="bench-head"
                style={{ flex: 'none', width: header.getSize() }}
              >
                <FlexRender header={header} />
              </div>
            )
          })}
          <Padding width={paddingRight} />
        </div>
        <div
          style={{
            height: rowVirtualizer.getTotalSize(),
            position: 'relative',
          }}
        >
          {rowVirtualizer.getVirtualItems().map((virtualRow) => (
            <TanStackRow
              key={virtualRow.key}
              row={rows[virtualRow.index]}
              index={virtualRow.index}
              start={virtualRow.start}
              virtualColumns={virtualColumns}
              paddingLeft={paddingLeft}
              paddingRight={paddingRight}
            />
          ))}
        </div>
      </div>
    </div>
  )
})

interface TanStackRowProps {
  row: BenchRow
  index: number
  start: number
  /** The same array until the visible columns change. */
  virtualColumns: VirtualItem[]
  paddingLeft: number
  paddingRight: number
}

const TanStackRow = React.memo(function TanStackRow({
  row,
  index,
  start,
  virtualColumns,
  paddingLeft,
  paddingRight,
}: TanStackRowProps) {
  const cells = row.getAllCells()
  return (
    <div
      data-bench-row={index}
      style={{
        display: 'flex',
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: ROW_HEIGHT,
        transform: `translateY(${start}px)`,
      }}
    >
      <Padding width={paddingLeft} />
      {virtualColumns.map((virtualColumn) => {
        const cell = cells[virtualColumn.index]
        return (
          <div
            key={cell.id}
            data-bench-column={virtualColumn.index}
            style={{ flex: 'none', width: cell.column.getSize() }}
          >
            <FlexRender cell={cell} />
          </div>
        )
      })}
      <Padding width={paddingRight} />
    </div>
  )
})

function Padding({ width }: { width: number }) {
  return width > 0 ? <div style={{ flex: 'none', width }} /> : null
}

import * as React from 'react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../src'
import type { TableHandle } from '../../src'
import {
  COLUMNS,
  COLUMN_WIDTH,
  HEADER_HEIGHT,
  OVERSCAN_PX,
  ROW_HEIGHT,
  cellText,
  columnTitle,
} from './data'
import type { GridHandle, GridProps } from './grid'

/** This package's table, used as its README shows. */
export const LooptableGrid = React.forwardRef<GridHandle, GridProps>(
  function LooptableGrid({ rowCount }, ref) {
    const table = React.useRef<TableHandle>(null)
    const root = React.useRef<HTMLDivElement>(null)

    React.useImperativeHandle(ref, () => {
      const findScroller = () =>
        root.current!.querySelector<HTMLElement>('.lt-scroller')!
      return {
        get scroller() {
          return findScroller()
        },
        scrollToRow(index) {
          table.current!.scrollToRow(index, 'start')
        },
        logicalScrollTop() {
          // The table pages its scroll area, so scrollTop alone isn't the
          // position. The spacer above the rows is as tall as the first
          // rendered row's native top, which gives the paging offset.
          const scroller = findScroller()
          const spacer = scroller.querySelector('.lt-body')?.firstElementChild
          const first = scroller.querySelector<HTMLElement>(
            '.lt-block [data-bench-row]',
          )
          if (!spacer || !first) return scroller.scrollTop
          const offset =
            Number(first.dataset.benchRow) * ROW_HEIGHT -
            spacer.getBoundingClientRect().height
          return scroller.scrollTop + offset
        },
      }
    }, [])

    const renderRow = React.useCallback(
      (row: number) => (
        <TableRow data-bench-row={row}>
          {COLUMNS.map((column) => (
            <TableCell key={column} data-bench-column={column}>
              {cellText(row, column)}
            </TableCell>
          ))}
        </TableRow>
      ),
      [],
    )

    return (
      <div ref={root} style={{ height: '100vh' }}>
        <Table
          ref={table}
          rowHeight={ROW_HEIGHT}
          headerHeight={HEADER_HEIGHT}
          overscan={OVERSCAN_PX}
          style={{ height: '100%' }}
        >
          <TableHeader className="bench-header">
            <TableRow>
              {COLUMNS.map((column) => (
                <TableHead
                  key={column}
                  width={COLUMN_WIDTH}
                  className="bench-head"
                >
                  {columnTitle(column)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody count={rowCount}>{renderRow}</TableBody>
        </Table>
      </div>
    )
  },
)

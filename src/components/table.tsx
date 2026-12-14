import * as React from 'react'
import { useGridVirtualizer } from '../hooks/use-grid-virtualizer'
import { useIsomorphicLayoutEffect } from '../hooks/use-isomorphic-layout-effect'
import type { ScrollAlign } from '../grid-virtualizer/grid-virtualizer'
import { fixedSizeAxis, variableSizeAxis } from '../virtual-scroll/axis'
import { resolveColumns, sameColumnSpecs } from '../columns'
import type { Column, ColumnSpec, ResizedWidths } from '../columns'
import {
  ColumnsContext,
  DetachedHeaderContext,
  TableContext,
  VisibleColumnsContext,
  VisibleRowsContext,
} from '../context'
import type { TableContextValue } from '../context'
import { TableBody } from './body'
import { TableHeader } from './header'
import { cx, flattenChildren } from '../utils'

export interface TableHandle {
  /**
   * Scrolls so that row `index` is at the start, center or end of the area
   * below the header. Safe for millions of rows; don't set `scrollTop` on the
   * scroller yourself for tables that large.
   */
  scrollToRow: (index: number, align?: ScrollAlign) => void
}

export type TableProps = Omit<
  React.ComponentPropsWithoutRef<'div'>,
  'children'
> & {
  children: React.ReactNode
  /** Height of every body row, in px. Default 32. */
  rowHeight?: number
  /** Height of the header, in px. Default 36. */
  headerHeight?: number
  /**
   * Makes the table as tall as its rows, up to this height, and scroll past
   * it. Without it, the table fills its parent, which must have a height.
   */
  maxHeight?: number | string
  /** Extra px rendered beyond the visible area on every side. Default 200. */
  overscan?: number
  /** Whether users can drag header edges to resize columns. Default true. */
  resizableColumns?: boolean
}

const NO_RESIZED_WIDTHS: ResizedWidths = {}

/**
 * The root of the table. It owns the scroll container and decides which rows
 * and columns are rendered; the parts inside it read that from context.
 *
 * Columns come from the `<TableHead>`s in the header row, and the row count
 * from `<TableBody>`. Both report them here after they render, so the first
 * render of a table takes two passes, both before the browser paints.
 */
export const Table = React.forwardRef<TableHandle, TableProps>(function Table(
  {
    children,
    rowHeight = 32,
    headerHeight = 36,
    maxHeight,
    overscan,
    resizableColumns = true,
    className,
    style,
    ...rest
  },
  ref,
) {
  const [columnSpecs, setColumnSpecs] = React.useState<readonly ColumnSpec[]>(
    [],
  )
  const [resizedWidths, setResizedWidths] =
    React.useState<ResizedWidths>(NO_RESIZED_WIDTHS)
  const [rowCount, setRowCount] = React.useState(0)
  const [hasInlineHeader, setInlineHeader] = React.useState(false)
  const [viewportWidth, setViewportWidth] = React.useState(0)

  const { headerChildren, bodyChildren } = React.useMemo(() => {
    const header: React.ReactNode[] = []
    const body: React.ReactNode[] = []
    for (const child of flattenChildren(children)) {
      if (React.isValidElement(child) && child.type === TableHeader) {
        header.push(child)
      } else {
        body.push(child)
      }
    }
    return { headerChildren: header, bodyChildren: body }
  }, [children])
  const hasDetachedHeader = headerChildren.length > 0
  const bodyOwnsScroller =
    bodyChildren.length > 0 &&
    bodyChildren.every(
      (child) => React.isValidElement(child) && child.type === TableBody,
    )

  const previousColumnsRef = React.useRef<readonly Column[]>([])
  const columns = React.useMemo(() => {
    const prev = previousColumnsRef.current
    const resolved = resolveColumns(
      columnSpecs,
      resizedWidths,
      resizableColumns,
      viewportWidth,
    )
    const next = resolved.map((col, index) => {
      const existing = prev[index]
      if (
        existing &&
        existing.width === col.width &&
        existing.minWidth === col.minWidth &&
        existing.maxWidth === col.maxWidth &&
        existing.resizable === col.resizable
      ) {
        return existing
      }
      return col
    })
    previousColumnsRef.current = next
    return next
  }, [columnSpecs, resizedWidths, resizableColumns, viewportWidth])
  const rowAxis = React.useMemo(
    () => fixedSizeAxis(rowCount, rowHeight),
    [rowCount, rowHeight],
  )
  const columnAxis = React.useMemo(
    () => variableSizeAxis(columns.map((column) => column.width)),
    [columns],
  )

  const grid = useGridVirtualizer({
    rows: rowAxis,
    columns: columnAxis,
    headerHeight: hasInlineHeader ? headerHeight : 0,
    overscan,
  })

  useIsomorphicLayoutEffect(() => {
    setViewportWidth(grid.viewportWidth)
  }, [grid.viewportWidth])

  // A different number of columns means different data: the dragged widths
  // no longer apply. (Not when the first columns arrive.)
  const columnCount = columns.length
  const previousColumnCount = React.useRef(columnCount)

  useIsomorphicLayoutEffect(() => {
    const previous = previousColumnCount.current
    previousColumnCount.current = columnCount
    if (previous === 0 || previous === columnCount) return
    setResizedWidths(NO_RESIZED_WIDTHS)
  }, [columnCount])

  React.useImperativeHandle(
    ref,
    () => ({
      scrollToRow: grid.scrollToRow,
    }),
    [grid.scrollToRow],
  )

  const declareColumns = React.useCallback(
    (specs: readonly ColumnSpec[]) =>
      setColumnSpecs((current) =>
        sameColumnSpecs(current, specs) ? current : specs,
      ),
    [],
  )
  const resizeColumn = React.useCallback(
    (index: number, width: number) =>
      setResizedWidths((current) =>
        current[index] === width ? current : { ...current, [index]: width },
      ),
    [],
  )

  const shrinkToFit = maxHeight !== undefined
  const scrollerStyle = React.useMemo<React.CSSProperties>(
    () => ({
      overflow: 'auto',
      // The table keeps the scroll position right itself; the browser's scroll
      // anchoring would fight it.
      overflowAnchor: 'none',
      flex: shrinkToFit ? '0 1 auto' : '1 1 0%',
      minHeight: 0,
    }),
    [shrinkToFit],
  )

  const context = React.useMemo<TableContextValue>(
    () => ({
      headerHeight,
      contentWidth: columnAxis.size,
      bodyOwnsScroller,
      scrollerRef: grid.scrollerRef,
      scrollerStyle,
      contentRef: grid.contentRef,
      spacerRef: grid.spacerRef,
      horizontalSpacerRef: grid.horizontalSpacerRef,
      blockRef: grid.blockRef,
      declareColumns,
      setRowCount,
      setInlineHeader,
      resizeColumn,
    }),
    [
      headerHeight,
      columnAxis.size,
      bodyOwnsScroller,
      grid.scrollerRef,
      scrollerStyle,
      grid.contentRef,
      grid.spacerRef,
      grid.horizontalSpacerRef,
      grid.blockRef,
      declareColumns,
      resizeColumn,
    ],
  )

  // Layout styles are inline, so the table works without a stylesheet.
  // Default `maxHeight` to `100vh` so an unsized `<Table>` cannot stretch to
  // the virtualizer's native content height (up to 12M px) and mount hundreds
  // of thousands of rows at once. The alternative would be `flex: '1 1 0px'`
  // on `.lt-scroller`, which avoids the freeze but collapses an unsized table
  // to 0px instead of rendering out of the box.
  const rootStyle = {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    maxHeight: maxHeight ?? '100vh',
    '--lt-row-height': `${rowHeight}px`,
    ...style,
  } as React.CSSProperties

  return (
    <div
      {...rest}
      role="grid"
      aria-rowcount={rowCount + 1}
      aria-colcount={columns.length}
      className={cx('lt-root', className)}
      style={rootStyle}
    >
      <TableContext.Provider value={context}>
        <ColumnsContext.Provider value={columns}>
          <VisibleColumnsContext.Provider value={grid.range.columns}>
            <VisibleRowsContext.Provider value={grid.range.rows}>
              {hasDetachedHeader && (
                <div
                  className="lt-header-clip"
                  style={{
                    flex: 'none',
                    height: headerHeight,
                    overflow: 'hidden',
                    zIndex: 2,
                  }}
                >
                  <div
                    ref={grid.headerTrackRef}
                    style={{
                      willChange: 'transform',
                      transform: 'translate3d(0px, 0, 0)',
                    }}
                  >
                    <DetachedHeaderContext.Provider value={true}>
                      {React.createElement(
                        React.Fragment,
                        null,
                        ...headerChildren,
                      )}
                    </DetachedHeaderContext.Provider>
                  </div>
                </div>
              )}
              {bodyOwnsScroller ? (
                React.createElement(React.Fragment, null, ...bodyChildren)
              ) : (
                <div
                  ref={grid.scrollerRef}
                  tabIndex={0}
                  className="lt-scroller"
                  style={scrollerStyle}
                >
                  {React.createElement(React.Fragment, null, ...bodyChildren)}
                </div>
              )}
            </VisibleRowsContext.Provider>
          </VisibleColumnsContext.Provider>
        </ColumnsContext.Provider>
      </TableContext.Provider>
    </div>
  )
})

import * as React from 'react'
import { RowIndexContext, VisibleRowsContext } from '../context'
import { useIsomorphicLayoutEffect } from '../hooks/use-isomorphic-layout-effect'
import { useRowElements } from '../hooks/use-row-elements'
import type { RenderRow } from '../hooks/use-row-elements'
import { useTableContext } from '../hooks/use-table-context'
import { cx } from '../utils'

type BaseTableBodyProps = Omit<
  React.ComponentPropsWithoutRef<'div'>,
  'children'
>

export type TableBodyCountProps = BaseTableBodyProps & {
  /** Number of rows. */
  count: number
  items?: never
  /**
   * Renders row `rowIndex` as a `<TableRow>`. Called only for rows in view
   * (plus overscan).
   */
  children: RenderRow
}

export type TableBodyItemsProps<T> = BaseTableBodyProps & {
  /** Array of row items. */
  items: readonly T[]
  count?: never
  /**
   * Renders `item` at `rowIndex` as a `<TableRow>`. Called only for rows in
   * view (plus overscan).
   */
  children: (item: T, rowIndex: number) => React.ReactNode
}

export type TableBodyProps<T = unknown> =
  | TableBodyCountProps
  | TableBodyItemsProps<T>

/**
 * The body. Renders only the rows in view (plus the overscan), inside the
 * structure the virtualizer positions (see grid-virtualizer.ts).
 */
export function TableBody<T>(props: TableBodyProps<T>) {
  const table = useTableContext('TableBody')
  const visibleRows = React.useContext(VisibleRowsContext)

  let rowCount: number
  let renderRow: RenderRow
  let renderKey: unknown
  let dataKey: unknown
  let className: string | undefined
  let style: React.CSSProperties | undefined
  let rest: BaseTableBodyProps

  if (props.items !== undefined) {
    const {
      items,
      children,
      count: _count,
      className: cls,
      style: st,
      ...divProps
    } = props
    rowCount = items.length
    renderRow = (index) => children(items[index], index)
    renderKey = children
    dataKey = items
    className = cls
    style = st
    rest = divProps
  } else {
    const {
      count,
      children,
      items: _items,
      className: cls,
      style: st,
      ...divProps
    } = props
    rowCount = count
    renderRow = children
    renderKey = children
    dataKey = undefined
    className = cls
    style = st
    rest = divProps
  }

  const { setRowCount } = table
  useIsomorphicLayoutEffect(() => {
    setRowCount(rowCount)
  }, [rowCount, setRowCount])

  // The visible range can be one render behind a change in the row count.
  const start = visibleRows.start
  const end = Math.min(visibleRows.end, rowCount)
  const rows = useRowElements(renderRow, renderKey, dataKey, start, end)

  const bodyStyle: React.CSSProperties = {
    width: table.contentWidth,
    minWidth: '100%',
    contain: 'layout style',
  }

  const content = (
    <div
      {...(table.bodyOwnsScroller ? undefined : rest)}
      ref={table.contentRef}
      role="rowgroup"
      className={cx('lt-body', !table.bodyOwnsScroller && className)}
      // The virtualizer sets the height: all rows, capped for huge tables.
      style={table.bodyOwnsScroller ? bodyStyle : { ...bodyStyle, ...style }}
    >
      <div ref={table.spacerRef} style={{ contain: 'layout size' }} />
      {rows.length > 0 && (
        <>
          <div
            ref={table.horizontalSpacerRef}
            aria-hidden="true"
            style={{
              float: 'left',
              height: 1,
              contain: 'layout size',
            }}
          />
          <div
            ref={table.blockRef}
            className="lt-block"
            style={{
              position: 'sticky',
              contain: 'layout style',
              isolation: 'isolate',
            }}
          >
            {rows.map(({ index, slot, element }) => (
              <RowIndexContext.Provider key={slot} value={index}>
                {element}
              </RowIndexContext.Provider>
            ))}
          </div>
        </>
      )}
    </div>
  )

  if (!table.bodyOwnsScroller) return content

  return (
    <div
      {...rest}
      ref={table.scrollerRef}
      tabIndex={rest.tabIndex ?? 0}
      className={cx('lt-scroller', className)}
      style={{ ...table.scrollerStyle, ...style }}
    >
      {content}
    </div>
  )
}

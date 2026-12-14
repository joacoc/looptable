import * as React from 'react'
import { readColumnSpec, resolveColumn } from '../columns'
import {
  ColumnContext,
  ColumnsContext,
  RowIndexContext,
  SectionContext,
  VisibleColumnsContext,
} from '../context'
import { useIsomorphicLayoutEffect } from '../hooks/use-isomorphic-layout-effect'
import { useTableContext } from '../hooks/use-table-context'
import { cx, flattenChildren } from '../utils'

type RowProps = React.ComponentPropsWithoutRef<'div'> & {
  forwardedRef: React.ForwardedRef<HTMLDivElement>
}

/**
 * A row. In the header it holds the `<TableHead>`s that define the columns;
 * in the body it holds `<TableCell>`s, where cell n belongs to column n.
 */
export const TableRow = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<'div'>
>(function TableRow(props, ref) {
  const section = React.useContext(SectionContext)
  return section === 'header' ? (
    <HeaderRow {...props} forwardedRef={ref} />
  ) : (
    <BodyRow {...props} forwardedRef={ref} />
  )
})

/**
 * Declares the columns from its children's props, and renders every header
 * cell: there is one per column, so they aren't virtualized.
 */
function HeaderRow({
  children,
  className,
  style,
  forwardedRef,
  ...rest
}: RowProps) {
  const { declareColumns } = useTableContext('TableRow')
  const columns = React.useContext(ColumnsContext)
  const heads = React.useMemo(() => flattenChildren(children), [children])
  const specs = React.useMemo(() => heads.map(readColumnSpec), [heads])

  useIsomorphicLayoutEffect(() => {
    declareColumns(specs)
  }, [specs, declareColumns])

  return (
    <div
      {...rest}
      ref={forwardedRef}
      role="row"
      aria-rowindex={1}
      className={cx('lt-row lt-row-header', className)}
      style={{ display: 'flex', height: '100%', ...style }}
    >
      {heads.map((head, index) => (
        <ColumnContext.Provider
          key={index}
          // Until the table has the columns (right after the first render),
          // use the props as they are.
          value={
            columns[index] ??
            resolveColumn(specs[index], index, undefined, false)
          }
        >
          {head}
        </ColumnContext.Provider>
      ))}
    </div>
  )
}

/** Renders only the cells of the columns in view. */
function BodyRow({
  children,
  className,
  style,
  forwardedRef,
  ...rest
}: RowProps) {
  const rowIndex = React.useContext(RowIndexContext)
  const columns = React.useContext(ColumnsContext)
  const visibleColumns = React.useContext(VisibleColumnsContext)
  const cells = React.useMemo(() => flattenChildren(children), [children])

  if (rowIndex < 0) {
    throw new Error(
      '<TableRow> must be rendered inside <TableHeader> or <TableBody>.',
    )
  }

  const end = Math.min(visibleColumns.end, cells.length, columns.length)
  const visibleCells: React.ReactNode[] = []
  for (let index = visibleColumns.start; index < end; index++) {
    visibleCells.push(
      <ColumnContext.Provider key={index} value={columns[index]}>
        {cells[index]}
      </ColumnContext.Provider>,
    )
  }

  return (
    <div
      {...rest}
      ref={forwardedRef}
      role="row"
      // The header is row 1.
      aria-rowindex={rowIndex + 2}
      className={cx('lt-row', className)}
      style={{ display: 'flex', height: 'var(--lt-row-height)', ...style }}
    >
      {visibleCells}
    </div>
  )
}

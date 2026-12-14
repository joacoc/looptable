import * as React from 'react'
import { RowIndexContext } from '../context'
import { useColumn } from '../hooks/use-column'
import { cx } from '../utils'

/**
 * A body cell. Its width comes from its column. `data-row` and `data-column`
 * expose its zero-based position.
 */
export const TableCell = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<'div'>
>(function TableCell({ className, style, children, ...rest }, ref) {
  const column = useColumn('TableCell')
  const row = React.useContext(RowIndexContext)
  return (
    <div
      {...rest}
      ref={ref}
      role="gridcell"
      aria-colindex={column.index + 1}
      data-row={row}
      data-column={column.index}
      className={cx('lt-cell', className)}
      style={{
        boxSizing: 'border-box',
        flex: 'none',
        width: column.width,
        overflow: 'hidden',
        ...style,
      }}
    >
      {children}
    </div>
  )
})

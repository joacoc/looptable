import * as React from 'react'
import { startColumnResize } from '../columns'
import type { ColumnSpec } from '../columns'
import { DetachedHeaderContext, SectionContext } from '../context'
import { useColumn } from '../hooks/use-column'
import { useIsomorphicLayoutEffect } from '../hooks/use-isomorphic-layout-effect'
import { useTableContext } from '../hooks/use-table-context'
import { cx } from '../utils'

/**
 * The header, which stays at the top while the body scrolls. Put one
 * `<TableRow>` of `<TableHead>`s in it: they define the table's columns.
 */
export function TableHeader({
  className,
  style,
  children,
  ...rest
}: React.ComponentPropsWithoutRef<'div'>) {
  const { headerHeight, contentWidth, setInlineHeader } =
    useTableContext('TableHeader')
  const detached = React.useContext(DetachedHeaderContext)

  useIsomorphicLayoutEffect(() => {
    if (detached) return
    setInlineHeader(true)
    return () => setInlineHeader(false)
  }, [detached, setInlineHeader])
  return (
    <div
      {...rest}
      role="rowgroup"
      className={cx('lt-header', className)}
      style={{
        ...(!detached && {
          position: 'sticky',
          top: 0,
          zIndex: 2,
        }),
        boxSizing: 'border-box',
        height: headerHeight,
        width: contentWidth,
        minWidth: '100%',
        ...style,
      }}
    >
      <SectionContext.Provider value="header">
        {children}
      </SectionContext.Provider>
    </div>
  )
}

export type TableHeadProps = React.ComponentPropsWithoutRef<'div'> & ColumnSpec

/**
 * A column header. Its `width`, `minWidth`, `maxWidth` and `resizable` props
 * define the column. The header row reads them from the element, so set them
 * on the element that is a direct child of the header `<TableRow>`.
 */
export const TableHead = React.forwardRef<HTMLDivElement, TableHeadProps>(
  function TableHead(
    {
      // Read by the header row (see row.tsx); kept off the DOM here.
      width: _width,
      flex: _flex,
      minWidth: _minWidth,
      maxWidth: _maxWidth,
      resizable: _resizable,
      className,
      style,
      children,
      ...rest
    },
    ref,
  ) {
    const { resizeColumn } = useTableContext('TableHead')
    const column = useColumn('TableHead')
    return (
      <div
        {...rest}
        ref={ref}
        role="columnheader"
        aria-colindex={column.index + 1}
        className={cx('lt-head', className)}
        style={{
          position: 'relative',
          boxSizing: 'border-box',
          flex: 'none',
          width: column.width,
          overflow: 'hidden',
          ...style,
        }}
      >
        <span className="lt-head-content">{children}</span>
        {column.resizable && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize column"
            className="lt-resize"
            onPointerDown={(event) =>
              startColumnResize(event, column, resizeColumn)
            }
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              right: 0,
              width: 8,
              cursor: 'col-resize',
              touchAction: 'none',
            }}
          />
        )}
      </div>
    )
  },
)

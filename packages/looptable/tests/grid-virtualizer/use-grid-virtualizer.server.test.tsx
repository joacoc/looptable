// @vitest-environment node
import * as React from 'react'
import { renderToString } from 'react-dom/server'
import { expect, it } from 'vitest'
import { fixedSizeAxis, variableSizeAxis } from '../../src/virtual-scroll/axis'
import { useGridVirtualizer } from '../../src/hooks/use-grid-virtualizer'

function Grid() {
  const rows = React.useMemo(() => fixedSizeAxis(1000, 32), [])
  const columns = React.useMemo(() => variableSizeAxis([100, 100]), [])
  const grid = useGridVirtualizer({ rows, columns, headerHeight: 36 })
  return (
    <div ref={grid.scrollerRef}>
      {`rows ${grid.range.rows.start}-${grid.range.rows.end}`}
    </div>
  )
}

it('renders on the server, with no rows until the browser measures', () => {
  expect(renderToString(<Grid />)).toContain('rows 0-0')
})

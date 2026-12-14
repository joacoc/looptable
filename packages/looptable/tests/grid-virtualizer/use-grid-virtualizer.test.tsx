// @vitest-environment jsdom
import * as React from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixedSizeAxis, variableSizeAxis } from '../../src/virtual-scroll/axis'
import { useGridVirtualizer } from '../../src/hooks/use-grid-virtualizer'
import type { GridVirtualizerHandle } from '../../src/hooks/use-grid-virtualizer'
import {
  fakeScrollerLayout,
  installAnimationFrames,
  scrollTo,
} from '../fake-browser'

// These tests check what is in the DOM at the end of a task or a frame, which
// act() would hide by flushing everything.
;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = false

const ROW_HEIGHT = 32

/** A minimal grid on the hook, with three 100 px columns. */
function Grid({
  rowCount,
  initialRow,
  onHandle,
}: {
  rowCount: number
  initialRow?: number
  onHandle?: (grid: GridVirtualizerHandle) => void
}) {
  const rows = React.useMemo(
    () => fixedSizeAxis(rowCount, ROW_HEIGHT),
    [rowCount],
  )
  const columns = React.useMemo(() => variableSizeAxis([100, 100, 100]), [])
  const grid = useGridVirtualizer({
    rows,
    columns,
    headerHeight: 36,
    overscan: 0,
  })
  onHandle?.(grid)

  const scrollerRef = React.useCallback(
    (element: HTMLDivElement | null) => {
      if (element) {
        fakeScrollerLayout(element, {
          width: 300,
          height: 636,
          headerHeight: 36,
          contentWidth: 300,
        })
      }
      grid.scrollerRef.current = element
    },
    [grid.scrollerRef],
  )

  React.useEffect(() => {
    if (initialRow !== undefined) grid.scrollToRow(initialRow)
  }, [grid, initialRow])

  const { rows: rowRange, columns: columnRange } = grid.range
  return (
    <div ref={scrollerRef} data-scroller="">
      <div style={{ position: 'sticky', top: 0, height: 36 }} />
      <div ref={grid.contentRef} data-content="">
        <div ref={grid.spacerRef} data-spacer="" />
        {rowRange.end > rowRange.start && (
          <div ref={grid.blockRef} style={{ position: 'sticky' }}>
            {indexes(rowRange.start, rowRange.end).map((row) => (
              <div key={row} data-row={row}>
                {indexes(columnRange.start, columnRange.end).map((column) => (
                  <span key={column}>
                    {row}:{column}
                  </span>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

const indexes = (start: number, end: number) =>
  Array.from({ length: end - start }, (_, i) => start + i)

const microtasks = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}
const macrotask = () => new Promise((resolve) => setTimeout(resolve, 0))

let frames: ReturnType<typeof installAnimationFrames>
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  frames = installAnimationFrames()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  root.unmount()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

const renderedRows = () =>
  [...host.querySelectorAll<HTMLElement>('[data-row]')].map((row) =>
    Number(row.dataset.row),
  )
const scroller = () => host.querySelector<HTMLElement>('[data-scroller]')!
const spacer = () => host.querySelector<HTMLElement>('[data-spacer]')!

describe('useGridVirtualizer', () => {
  it('renders the rows in view in the task that mounts, before the browser paints', async () => {
    // Records the DOM once the mount's task has run all its microtasks: the
    // last moment before the browser could paint.
    let atEndOfMountTask: number[] | undefined
    function Probe() {
      React.useLayoutEffect(() => {
        let chain = Promise.resolve()
        for (let i = 0; i < 20; i++) chain = chain.then(() => {})
        void chain.then(() => (atEndOfMountTask = renderedRows()))
      }, [])
      return null
    }

    // An ordinary (not flushSync) render: React runs its passive effects,
    // where useSyncExternalStore subscribes, in a later task.
    root.render(
      <>
        <Grid rowCount={1000} />
        <Probe />
      </>,
    )
    for (let i = 0; i < 5; i++) await macrotask()

    // The first range is the viewport plus one row: 0..632 px.
    expect(atEndOfMountTask).toEqual(indexes(0, 20))
  })

  it('renders the rows for a new scroll position in the frame that handles the scroll', async () => {
    flushSync(() => root.render(<Grid rowCount={1000} />))
    frames.runAll()
    await microtasks()

    scrollTo(scroller(), 3200)
    frames.run()
    await microtasks() // No macrotask: this all happens before the paint.

    // 3200 px is a long jump, so the viewport plus one row: 3168..3832 px.
    expect(renderedRows()).toEqual(indexes(99, 120))
    expect(spacer().style.height).toBe(`${99 * ROW_HEIGHT}px`)
  })

  it('scrollToRow works from an effect, without React warnings', async () => {
    const error = vi.spyOn(console, 'error')
    flushSync(() => root.render(<Grid rowCount={1000} initialRow={500} />))
    await macrotask()
    frames.runAll()
    await microtasks()

    expect(scroller().scrollTop).toBe(500 * ROW_HEIGHT)
    expect(renderedRows()[0]).toBe(500)
    expect(error).not.toHaveBeenCalled()
  })

  it('scrollToRow works from outside React', async () => {
    let grid!: GridVirtualizerHandle
    flushSync(() =>
      root.render(
        <Grid rowCount={1000} onHandle={(handle) => (grid = handle)} />,
      ),
    )
    grid.scrollToRow(700, 'end')
    frames.runAll()
    await microtasks()

    const rows = renderedRows()
    expect(rows[rows.length - 1]).toBe(700)
  })

  it('stops following the scroller after unmounting', async () => {
    flushSync(() => root.render(<Grid rowCount={1000} />))
    await macrotask()
    frames.runAll()
    const element = scroller()
    root.unmount()
    root = createRoot(host)

    scrollTo(element, 500)
    expect(frames.pending).toBe(0)
  })
})

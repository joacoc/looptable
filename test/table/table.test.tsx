// @vitest-environment jsdom
import * as React from 'react'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../src'
import { ColumnContext } from '../../src/context'
import type { TableHandle, TableProps } from '../../src'
import {
  fakeScrollerLayout,
  installAnimationFrames,
  installPointerEvents,
  scrollTo,
} from '../fake-browser'

// A 400 x 600 body scroller below the detached 36 px header.
const SIZE = { width: 400, height: 600, headerHeight: 0 }

let frames: ReturnType<typeof installAnimationFrames>

beforeEach(() => {
  frames = installAnimationFrames()
  installPointerEvents()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const indexes = (start: number, end: number) =>
  Array.from({ length: end - start }, (_, i) => start + i)

type TestTableProps = Partial<TableProps> & {
  rowCount?: number
  columnCount?: number
  columnWidth?: number
  onRenderRow?: (row: number) => void
  tableRef?: React.Ref<TableHandle>
}

/** Rows of 32 px; cell text is "row:column". No overscan, to keep counts exact. */
function TestTable({
  rowCount = 1000,
  columnCount = 10,
  columnWidth = 100,
  onRenderRow,
  tableRef,
  ...props
}: TestTableProps) {
  const renderRow = React.useCallback(
    (row: number) => {
      onRenderRow?.(row)
      return (
        <TableRow>
          {indexes(0, columnCount).map((column) => (
            <TableCell key={column}>{`${row}:${column}`}</TableCell>
          ))}
        </TableRow>
      )
    },
    [columnCount, onRenderRow],
  )
  return (
    <Table ref={tableRef} overscan={0} {...props}>
      <TableHeader>
        <TableRow>
          {indexes(0, columnCount).map((column) => (
            <TableHead key={column} width={columnWidth}>
              {`Column ${column}`}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody count={rowCount}>{renderRow}</TableBody>
    </Table>
  )
}

/** Renders `ui`, then gives its scroller a size, as the browser's first layout would. */
function renderTable(ui: React.ReactElement, size = SIZE) {
  const result = render(ui)
  const scroller = result.container.querySelector<HTMLElement>('.lt-scroller')!
  fakeScrollerLayout(scroller, { ...size, contentSelector: '.lt-body' })
  act(() => {
    window.dispatchEvent(new Event('resize'))
    frames.runAll()
  })
  return { ...result, scroller }
}

function scroll(scroller: HTMLElement, top: number, left?: number) {
  act(() => {
    scrollTo(scroller, top, left)
    frames.runAll()
  })
}

const bodyRows = (container: HTMLElement) =>
  [...container.querySelectorAll('.lt-body [role="row"]')].map(
    (row) => Number(row.getAttribute('aria-rowindex')) - 2,
  )
const textOfRow = (container: HTMLElement, row: number) =>
  [...container.querySelectorAll(`[data-row="${row}"]`)].map(
    (cell) => cell.textContent,
  )
const cell = (container: HTMLElement, row: number, column: number) =>
  container.querySelector<HTMLElement>(
    `[data-row="${row}"][data-column="${column}"]`,
  )!

describe('Table', () => {
  describe('rendering', () => {
    it('renders only the rows and columns in view', () => {
      const { container } = renderTable(<TestTable rowCount={1_000_000} />)
      // 600 px of 32 px rows, and 400 px of 100 px columns.
      expect(bodyRows(container)).toEqual(indexes(0, 19))
      expect(textOfRow(container, 0)).toEqual(['0:0', '0:1', '0:2', '0:3'])
      // Header cells are all rendered.
      expect(container.querySelectorAll('[role="columnheader"]')).toHaveLength(
        10,
      )
      const grid = container.querySelector('[role="grid"]')!
      expect(grid.getAttribute('aria-rowcount')).toBe('1000001')
      expect(grid.getAttribute('aria-colcount')).toBe('10')
    })

    it('detaches TableHeader from vertical scrolling and syncs it horizontally', () => {
      const { container, scroller } = renderTable(<TestTable />)
      const header = container.querySelector<HTMLElement>('.lt-header')!
      const clip = container.querySelector<HTMLElement>('.lt-header-clip')!
      const track = clip.firstElementChild as HTMLElement

      expect(scroller.contains(header)).toBe(false)
      expect(clip.contains(header)).toBe(true)
      expect(header.style.position).toBe('')
      expect(track.style.transform).toBe('translate3d(0px, 0, 0)')

      // Vertical scrolling leaves the header untouched; horizontal scrolling shifts it.
      scroll(scroller, 3200, 250)
      expect(track.style.transform).toBe('translate3d(-250px, 0, 0)')

      // Horizontal offset lives on the floated sibling spacer, not block marginLeft,
      // so the sticky block can pin leftward without blank frames.
      const block = container.querySelector<HTMLElement>('.lt-block')!
      const hSpacer = block.previousElementSibling as HTMLElement
      expect(hSpacer.style.float).toBe('left')
      expect(hSpacer.style.width).toBe('200px')
      expect(block.style.marginLeft).toBe('')

      scroll(scroller, 6400, 0)
      expect(track.style.transform).toBe('translate3d(0px, 0, 0)')
      expect(hSpacer.style.width).toBe('0px')
    })

    it('falls back to a sticky header when TableHeader is wrapped', () => {
      function WrappedHeader() {
        return (
          <TableHeader>
            <TableRow>
              <TableHead width={120}>Wrapped</TableHead>
            </TableRow>
          </TableHeader>
        )
      }
      const { container, scroller } = renderTable(
        <Table overscan={0}>
          <WrappedHeader />
          <TableBody count={100}>
            {(row) => (
              <TableRow>
                <TableCell>{`row ${row}`}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>,
        { width: 400, height: 636, headerHeight: 36 },
      )
      const header = container.querySelector<HTMLElement>('.lt-header')!
      expect(container.querySelector('.lt-header-clip')).toBeNull()
      expect(scroller.contains(header)).toBe(true)
      expect(header.style.position).toBe('sticky')
      expect(bodyRows(container)).toEqual(indexes(0, 19))
    })

    it('renders other rows and columns when scrolled', () => {
      const { container, scroller } = renderTable(<TestTable />)
      scroll(scroller, 3200, 250)
      // Rows at 3200..3800 px, columns at 250..650 px.
      expect(bodyRows(container)).toEqual(indexes(100, 119))
      expect(textOfRow(container, 100)).toEqual([
        '100:2',
        '100:3',
        '100:4',
        '100:5',
        '100:6',
      ])
    })

    it('renders one new row when scrolled by one row', () => {
      const onRenderRow = vi.fn()
      const { scroller } = renderTable(<TestTable onRenderRow={onRenderRow} />)
      onRenderRow.mockClear()
      scroll(scroller, 32)
      expect(onRenderRow.mock.calls).toEqual([[19]])
    })

    it('recycles row DOM nodes across a scroll jump', () => {
      const { container, scroller } = renderTable(<TestTable />)
      const beforeNodes = [
        ...container.querySelectorAll('.lt-body [role="row"]'),
      ]
      expect(beforeNodes.length).toBeGreaterThan(0)

      scroll(scroller, 3200)
      const afterNodes = [
        ...container.querySelectorAll('.lt-body [role="row"]'),
      ]
      expect(afterNodes).toEqual(beforeNodes)
      expect(textOfRow(container, 100)).toEqual([
        '100:0',
        '100:1',
        '100:2',
        '100:3',
      ])
    })

    it('sizes cells from the TableHead props', () => {
      const { container } = renderTable(<TestTable columnWidth={150} />)
      expect(cell(container, 0, 0).style.width).toBe('150px')
      expect(
        container.querySelector<HTMLElement>('[role="columnheader"]')!.style
          .width,
      ).toBe('150px')
      expect(
        container.querySelector<HTMLElement>('.lt-header')!.style.width,
      ).toBe('1500px')
    })

    it('renders from an items array and updates when items change', () => {
      const renderItem = vi.fn((item: { name: string }, index: number) => (
        <TableRow>
          <TableCell>{`${item.name} ${index}`}</TableCell>
        </TableRow>
      ))
      const ui = (items: ReadonlyArray<{ name: string }>) => (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Only column</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody items={items}>{renderItem}</TableBody>
        </Table>
      )
      const initial = [
        { name: 'row' },
        { name: 'row' },
        { name: 'row' },
        { name: 'row' },
      ]
      const { container, rerender } = renderTable(ui(initial))
      expect(bodyRows(container)).toEqual([0, 1, 2, 3])
      expect(textOfRow(container, 3)).toEqual(['row 3'])
      expect(
        container.querySelector('[role="grid"]')!.getAttribute('aria-rowcount'),
      ).toBe('5')

      // Re-rendering with the same items and render function reuses cached rows.
      const callsBeforeSameRerender = renderItem.mock.calls.length
      rerender(ui(initial))
      expect(renderItem.mock.calls.length).toBe(callsBeforeSameRerender)

      // Passing a new items array invalidates the cache even with the same render function.
      rerender(
        ui([
          { name: 'changed' },
          { name: 'changed' },
          { name: 'changed' },
          { name: 'changed' },
        ]),
      )
      expect(textOfRow(container, 3)).toEqual(['changed 3'])
    })

    it('expands unsized columns to fill the available viewport width', () => {
      const { container } = renderTable(
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead width={100}>ID</TableHead>
              <TableHead>Name</TableHead>
              <TableHead flex={2}>Email</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody count={5}>
            {(i) => (
              <TableRow>
                <TableCell>{i}</TableCell>
                <TableCell>Alice</TableCell>
                <TableCell>alice@example.com</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>,
        { width: 700, height: 320, headerHeight: 0 },
      )
      const heads = [...container.querySelectorAll<HTMLElement>('.lt-head')]
      expect(heads.map((h) => h.style.width)).toEqual([
        '100px',
        '200px',
        '400px',
      ])
    })

    it('applies TableBody className and style to the viewport-sized scroller', () => {
      const { container, scroller } = renderTable(
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Only column</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody
            count={10}
            className="custom-body"
            style={{ border: '1px solid red' }}
          >
            {(i) => (
              <TableRow>
                <TableCell>{i}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>,
      )
      const body = container.querySelector<HTMLElement>('.lt-body')!
      const clip = container.querySelector<HTMLElement>('.lt-header-clip')!
      expect(scroller.classList.contains('custom-body')).toBe(true)
      expect(scroller.style.border).toBe('1px solid red')
      expect(body.classList.contains('custom-body')).toBe(false)
      expect(body.style.border).toBe('')
      expect(clip.style.marginInlineEnd).toBe('')
    })

    it('caps maxHeight to 100vh by default when no maxHeight is given', () => {
      const { container } = renderTable(<TestTable rowCount={100} />)
      const root = container.querySelector<HTMLElement>('.lt-root')!
      expect(root.style.maxHeight).toBe('100vh')
    })

    it('shrinks to fit its rows when given maxHeight', () => {
      const { container, scroller } = renderTable(
        <TestTable rowCount={3} maxHeight={400} />,
      )
      const root = container.querySelector<HTMLElement>('.lt-root')!
      expect(root.style.maxHeight).toBe('400px')
      expect(root.style.display).toBe('flex')
      expect(scroller.style.position).toBe('')
      expect(
        container.querySelector<HTMLElement>('.lt-body')!.style.height,
      ).toBe('96px')
    })

    it('explains what is wrong when a part is outside <Table>', () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      expect(() =>
        render(<TableBody count={1}>{() => null}</TableBody>),
      ).toThrow('<TableBody> must be rendered inside <Table>.')
      expect(() =>
        render(
          <Table>
            <TableCell />
          </Table>,
        ),
      ).toThrow('<TableCell> must be rendered inside a <TableRow>.')
    })
  })

  describe('column resizing', () => {
    it('resizes a column by dragging the edge of its header', () => {
      const { container } = renderTable(<TestTable />)
      const handle =
        container.querySelectorAll<HTMLElement>('[role="separator"]')[1]

      fireEvent.pointerDown(handle, { button: 0, clientX: 200 })
      fireEvent.pointerMove(handle, { clientX: 260 })
      expect(cell(container, 0, 1).style.width).toBe('160px')

      // Not narrower than the default minimum of 48 px.
      fireEvent.pointerMove(handle, { clientX: -500 })
      expect(cell(container, 0, 1).style.width).toBe('48px')

      fireEvent.pointerUp(handle)
      fireEvent.pointerMove(handle, { clientX: 400 })
      expect(cell(container, 0, 1).style.width).toBe('48px')
    })

    it('does not loop when dragging a flex column toggles scroller clientWidth', () => {
      const { container, scroller } = renderTable(
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead flex={2}>Package</TableHead>
              <TableHead>Version</TableHead>
              <TableHead width={110}>Channel</TableHead>
              <TableHead>Downloads</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody count={5}>
            {(i) => (
              <TableRow>
                <TableCell>{i}</TableCell>
                <TableCell>1.0.0</TableCell>
                <TableCell>stable</TableCell>
                <TableCell>100</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>,
        { width: 700, height: 320, headerHeight: 0 },
      )

      // Simulate a scrollbar toggling clientWidth between 700 and 689 whenever
      // content width crosses 695px.
      Object.defineProperty(scroller, 'clientWidth', {
        configurable: true,
        get() {
          const body = scroller.querySelector<HTMLElement>('.lt-body')
          const w = body ? parseFloat(body.style.width) : 0
          return w >= 695 ? 689 : 700
        },
      })

      const handle =
        container.querySelectorAll<HTMLElement>('[role="separator"]')[1]
      expect(() => {
        fireEvent.pointerDown(handle, { button: 0, clientX: 200 })
        fireEvent.pointerMove(handle, { clientX: 350 })
        fireEvent.pointerMove(handle, { clientX: 500 })
        fireEvent.pointerUp(handle)
      }).not.toThrow()
    })

    it('forgets dragged widths when the number of columns changes', () => {
      const { container, rerender } = renderTable(<TestTable />)
      const handle = container.querySelector<HTMLElement>('[role="separator"]')!
      fireEvent.pointerDown(handle, { button: 0, clientX: 100 })
      fireEvent.pointerMove(handle, { clientX: 150 })
      fireEvent.pointerUp(handle)
      expect(cell(container, 0, 0).style.width).toBe('150px')

      rerender(<TestTable columnCount={5} />)
      act(() => frames.runAll())
      expect(cell(container, 0, 0).style.width).toBe('100px')
    })

    it('only updates ColumnContext for the resized column', () => {
      const renderedColumns: number[] = []
      function TrackedCell({ children }: { children: React.ReactNode }) {
        const column = React.useContext(ColumnContext)!
        renderedColumns.push(column.index)
        return <TableCell>{children}</TableCell>
      }
      const { container } = renderTable(
        <Table overscan={0}>
          <TableHeader>
            <TableRow>
              <TableHead width={100}>Col 0</TableHead>
              <TableHead width={100}>Col 1</TableHead>
              <TableHead width={100}>Col 2</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody count={2}>
            {(row) => (
              <TableRow>
                <TrackedCell>{`${row}:0`}</TrackedCell>
                <TrackedCell>{`${row}:1`}</TrackedCell>
                <TrackedCell>{`${row}:2`}</TrackedCell>
              </TableRow>
            )}
          </TableBody>
        </Table>,
      )

      renderedColumns.length = 0
      const handle =
        container.querySelectorAll<HTMLElement>('[role="separator"]')[1]
      fireEvent.pointerDown(handle, { button: 0, clientX: 200 })
      fireEvent.pointerMove(handle, { clientX: 240 })
      fireEvent.pointerUp(handle)

      expect(cell(container, 0, 1).style.width).toBe('140px')
      expect(renderedColumns).toEqual([1, 1])
    })

    it('uses the full scroller height when rendered without a TableHeader', () => {
      const { container } = renderTable(
        <Table overscan={0} headerHeight={100}>
          <TableBody count={100}>
            {(row) => (
              <TableRow>
                <TableCell>{`row ${row}`}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>,
        { width: 400, height: 600, headerHeight: 0 },
      )
      // 600 px / 32 px = 18.75 -> 19 rows (not 500 px / 32 px = 16 rows).
      expect(bodyRows(container)).toEqual(indexes(0, 19))
    })
  })

  describe('ref', () => {
    it('scrolls to a row', () => {
      const ref = React.createRef<TableHandle>()
      const { container } = renderTable(
        <TestTable rowCount={1_000_000} tableRef={ref} />,
      )
      act(() => {
        ref.current!.scrollToRow(500_000, 'center')
        frames.runAll()
      })
      expect(bodyRows(container)).toContain(500_000)
    })
  })
})

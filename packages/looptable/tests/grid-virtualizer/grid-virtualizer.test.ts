// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixedSizeAxis, variableSizeAxis } from '../../src/virtual-scroll/axis'
import { stickyInset } from '../../src/virtual-scroll/sticky'
import { GridVirtualizer } from '../../src/grid-virtualizer/grid-virtualizer'
import type { GridVirtualizerOptions } from '../../src/grid-virtualizer/grid-virtualizer'
import {
  createFakeGrid,
  installAnimationFrames,
  px,
  scrollTo,
} from '../fake-browser'
import type { FakeScrollerSize } from '../fake-browser'
import { createRandom } from '../random'

const ROW_HEIGHT = 32
const BODY_HEIGHT = 600

let frames: ReturnType<typeof installAnimationFrames>
let size: FakeScrollerSize

beforeEach(() => {
  frames = installAnimationFrames()
  // 20 columns of 100 px in a 500 x 636 scroller with a 36 px header, so the
  // area below the header is 600 px tall.
  size = { width: 500, height: 636, headerHeight: 36, contentWidth: 2000 }
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  document.body.replaceChildren()
})

function setup(rowCount: number, overscan = 64) {
  const grid = createFakeGrid(size)
  const options: GridVirtualizerOptions = {
    rows: fixedSizeAxis(rowCount, ROW_HEIGHT),
    columns: variableSizeAxis(Array.from({ length: 20 }, () => 100)),
    headerHeight: size.headerHeight,
    overscan,
  }
  const virtualizer = new GridVirtualizer(grid.elements, options)
  // Stand-in for the renderer: lay out each new range right away.
  virtualizer.subscribe(() => virtualizer.layout())
  virtualizer.setOptions(options)
  frames.runAll()
  const disconnect = virtualizer.connect()
  return { ...grid, virtualizer, options, disconnect }
}

/**
 * Where the rendered rows start and end, relative to the top of the area below
 * the header, and the logical scroll position that this shows.
 */
function renderedRowsOnScreen(grid: ReturnType<typeof setup>) {
  const { rows } = grid.options
  const range = grid.virtualizer.getRange().rows
  const top = px(grid.spacer.style.height) - grid.scroller.scrollTop
  const height = rows.start(range.end) - rows.start(range.start)
  return {
    top,
    bottom: top + height,
    logicalScroll: rows.start(range.start) - top,
  }
}

/**
 * Where `position: sticky` draws the rendered rows, as a browser would,
 * relative to the top of the area below the header. `naturalTop` is where
 * they'd be without sticky positioning: after the header and the spacer.
 * The block is pushed up if its bottom is lower than the scroller's bottom
 * less its `bottom` inset, then down if its top is higher than its `top`
 * inset; `top` wins when both apply. Leaves out the content's edges, which
 * hold the block in place only at the ends of the table.
 */
function stickyBlock(grid: ReturnType<typeof setup>) {
  const { rows } = grid.options
  const range = grid.virtualizer.getRange().rows
  const height = rows.start(range.end) - rows.start(range.start)
  const natural =
    size.headerHeight + px(grid.spacer.style.height) - grid.scroller.scrollTop
  let drawn = Math.min(
    natural,
    size.height - px(grid.block.style.bottom) - height,
  )
  drawn = Math.max(drawn, px(grid.block.style.top))
  return {
    naturalTop: natural - size.headerHeight,
    drawnTop: drawn - size.headerHeight,
    height,
  }
}

/**
 * Where `position: sticky` draws the rendered columns horizontally, including
 * the CSS constraint that a sticky element cannot move past its own
 * `margin-left` inside its containing block.
 */
function stickyBlockHorizontal(grid: ReturnType<typeof setup>) {
  const { columns } = grid.options
  const range = grid.virtualizer.getRange().columns
  const width = columns.start(range.end) - columns.start(range.start)
  const spacerWidth = px(grid.horizontalSpacer.style.width || '0')
  const marginLeft = px(grid.block.style.marginLeft || '0')
  const scrollLeft = grid.scroller.scrollLeft
  const natural = spacerWidth + marginLeft - scrollLeft
  let drawn = Math.min(
    natural,
    size.width - px(grid.block.style.right) - width,
  )
  drawn = Math.max(drawn, px(grid.block.style.left))
  // Containing block bounds, inset by the block's own left margin.
  const minDrawn = marginLeft - scrollLeft
  const maxDrawn = columns.size - width - scrollLeft
  drawn = Math.min(Math.max(drawn, minDrawn), maxDrawn)
  return { naturalLeft: natural, drawnLeft: drawn, width }
}

describe('GridVirtualizer', () => {
  it('renders the viewport first, then adds the overscan', () => {
    const grid = createFakeGrid(size)
    const options: GridVirtualizerOptions = {
      rows: fixedSizeAxis(1000, ROW_HEIGHT),
      columns: variableSizeAxis(Array.from({ length: 20 }, () => 100)),
      headerHeight: 36,
      overscan: 64,
    }
    const virtualizer = new GridVirtualizer(grid.elements, options)
    virtualizer.setOptions(options)

    // 0..600 px plus one row: rows 0-19. 0..500 px plus 32 px: columns 0-5.
    const first = virtualizer.getRange()
    expect(first).toEqual({
      rows: { start: 0, end: 20 },
      columns: { start: 0, end: 6 },
    })
    expect(frames.pending).toBe(1)

    frames.run()
    // 0..664 px: rows 0-20. The columns didn't change and keep their object.
    const second = virtualizer.getRange()
    expect(second.rows).toEqual({ start: 0, end: 21 })
    expect(second.columns).toBe(first.columns)
    expect(frames.pending).toBe(0)
  })

  it('updates once per frame, and notifies only when the range changes', () => {
    const grid = setup(1000)
    const listener = vi.fn()
    grid.virtualizer.subscribe(listener)

    scrollTo(grid.scroller, 3)
    scrollTo(grid.scroller, 5)
    expect(frames.pending).toBe(1)
    frames.run()
    // 0..669 px still ends in row 20.
    expect(listener).not.toHaveBeenCalled()

    scrollTo(grid.scroller, 10)
    frames.run()
    // 0..674 px reaches row 21.
    expect(listener).toHaveBeenCalledTimes(1)
    expect(grid.virtualizer.getRange().rows).toEqual({ start: 0, end: 22 })
  })

  it('positions the rendered rows', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const grid = setup(1000)
    scrollTo(grid.scroller, 3200, 250)
    frames.runAll()

    const { rows, columns } = grid.virtualizer.getRange()
    expect(rows).toEqual({ start: 98, end: 121 })
    expect(columns).toEqual({ start: 1, end: 9 })
    expect(grid.content.style.height).toBe('32000px')
    expect(grid.spacer.style.height).toBe(`${98 * ROW_HEIGHT}px`)
    // Math.random() is 0.5: the slack is half a row, and half of the 32 px
    // step used for columns. `top` comes from the scroller's height, `bottom`
    // from the height below the header.
    const horizontal = `${stickyInset(500, 800, 16)}px`
    expect(grid.block.style.top).toBe(
      `${stickyInset(636, 23 * ROW_HEIGHT, 16)}px`,
    )
    expect(grid.block.style.bottom).toBe(
      `${stickyInset(600, 23 * ROW_HEIGHT, 16)}px`,
    )
    expect(grid.block.style.left).toBe(horizontal)
    expect(grid.block.style.right).toBe(horizontal)
    expect(grid.block.style.width).toBe('800px')
    expect(grid.horizontalSpacer.style.width).toBe('100px')
    expect(grid.block.style.marginLeft).toBe('')
  })

  it('covers the viewport after every frame, in small and huge tables', () => {
    const random = createRandom(9)
    for (const rowCount of [50, 10_000, 2_000_000, 10_000_000]) {
      const grid = setup(rowCount)
      const total = rowCount * ROW_HEIGHT
      for (let step = 0; step < 300; step++) {
        const delta = random.pick([40, 1_000, 300_000]) * random.float(-1, 1)
        scrollTo(grid.scroller, grid.scroller.scrollTop + delta)
        frames.runAll()

        const { top, bottom, logicalScroll } = renderedRowsOnScreen(grid)
        expect(top).toBeLessThanOrEqual(0)
        expect(bottom).toBeGreaterThanOrEqual(
          Math.min(BODY_HEIGHT, total - logicalScroll),
        )
      }
      grid.disconnect()
    }
  })

  it('draws the rows where they belong, below the header', () => {
    const random = createRandom(4)
    vi.spyOn(Math, 'random').mockImplementation(random.next)
    const grid = setup(10_000, 200)
    const total = 10_000 * ROW_HEIGHT
    for (let step = 0; step < 300; step++) {
      // Stay clear of the table's ends, where the content's edges also hold
      // the block in place.
      const target = random.float(5_000, total - 5_000)
      scrollTo(grid.scroller, target)
      // The first frame after a long jump renders only one row beyond the
      // viewport; the next adds the overscan. Both must be in place.
      for (let frame = 0; frame < 2; frame++) {
        frames.run()
        const block = stickyBlock(grid)
        expect(block.drawnTop).toBeCloseTo(block.naturalTop, 6)
      }
    }
  })

  it('covers the area below the header while the rows lag behind', () => {
    const random = createRandom(5)
    vi.spyOn(Math, 'random').mockImplementation(random.next)
    const grid = setup(10_000, 200)
    for (let step = 0; step < 300; step++) {
      scrollTo(grid.scroller, random.float(5_000, 300_000))
      if (random.next() < 0.5) frames.run()
      else frames.runAll()
      // Scroll on without running the frame, as the browser does when
      // JavaScript is late.
      grid.scroller.scrollTop +=
        random.pick([40, 400, 40_000]) * random.float(-1, 1)
      const block = stickyBlock(grid)
      expect(block.drawnTop).toBeLessThanOrEqual(0)
      expect(block.drawnTop + block.height).toBeGreaterThanOrEqual(BODY_HEIGHT)
    }
  })

  it('covers the viewport horizontally in both directions while columns lag behind', () => {
    const random = createRandom(7)
    vi.spyOn(Math, 'random').mockImplementation(random.next)
    const grid = setup(100, 100)
    const maxScrollLeft = grid.options.columns.size - size.width

    // Explicit fast jump right then all the way back left before JS catches up.
    scrollTo(grid.scroller, 0, maxScrollLeft)
    frames.runAll()
    grid.scroller.scrollLeft = 0
    const jumpedLeft = stickyBlockHorizontal(grid)
    expect(jumpedLeft.drawnLeft).toBeLessThanOrEqual(0)
    expect(jumpedLeft.drawnLeft + jumpedLeft.width).toBeGreaterThanOrEqual(
      size.width,
    )

    // Random bidirectional horizontal flings without running frames.
    for (let step = 0; step < 200; step++) {
      scrollTo(grid.scroller, 0, random.float(0, maxScrollLeft))
      if (random.next() < 0.5) frames.run()
      else frames.runAll()
      grid.scroller.scrollLeft = random.float(0, maxScrollLeft)
      const block = stickyBlockHorizontal(grid)
      expect(block.drawnLeft).toBeLessThanOrEqual(0)
      expect(block.drawnLeft + block.width).toBeGreaterThanOrEqual(size.width)
    }
  })

  it('pages a very tall table without moving the rows on screen', () => {
    const grid = setup(2_000_000)
    expect(grid.content.style.height).toBe('12000000px')

    grid.scroller.dispatchEvent(new Event('wheel'))
    scrollTo(grid.scroller, 11_000_000)
    frames.runAll()
    grid.scroller.dispatchEvent(new Event('wheel'))
    scrollTo(grid.scroller, 11_500_000)
    frames.run()

    // The scroll position jumped back to 2M px...
    expect(grid.scroller.scrollTop).toBe(2_000_000)
    // ...and the rows moved with it: the first rendered row is where its
    // logical position says, relative to the logical scroll position.
    const { rows } = grid.options
    const first = grid.virtualizer.getRange().rows.start
    expect(renderedRowsOnScreen(grid).top).toBe(rows.start(first) - 11_500_000)

    // Small scrolls after the jump don't jump again.
    grid.scroller.dispatchEvent(new Event('wheel'))
    scrollTo(grid.scroller, 2_001_000)
    frames.runAll()
    expect(grid.scroller.scrollTop).toBe(2_001_000)
  })

  it('maps a fast scrollbar drag to the bottom and back without bouncing', () => {
    const grid = setup(5_000_000)
    const maxNative = 12_000_000 - BODY_HEIGHT

    // Pull the scrollbar straight to the bottom in one frame.
    scrollTo(grid.scroller, maxNative)
    frames.runAll()

    expect(grid.scroller.scrollTop).toBe(maxNative)
    expect(grid.virtualizer.getRange().rows.end).toBe(5_000_000)
    const atBottom = renderedRowsOnScreen(grid)
    expect(atBottom.top).toBeLessThanOrEqual(0)
    expect(atBottom.bottom).toBeGreaterThanOrEqual(BODY_HEIGHT)

    // Pull straight back to the top in one frame.
    scrollTo(grid.scroller, 0)
    frames.runAll()

    expect(grid.scroller.scrollTop).toBe(0)
    expect(grid.virtualizer.getRange().rows.start).toBe(0)
  })

  it('starts a mid-table scrollbar drag smoothly from the current position', () => {
    const grid = setup(5_000_000)
    const maxNative = 12_000_000 - BODY_HEIGHT

    // Jump to the middle of 5M rows: native scrollTop lands at 2M.
    grid.virtualizer.scrollToRow(2_500_000, 'start')
    frames.runAll()
    expect(grid.scroller.scrollTop).toBe(2_000_000)

    // Drag the scrollbar halfway from 2M toward maxNative: logical advances
    // past 2.5M instead of snapping backward, and scrollTop is never rewritten.
    const midDrag = Math.round((2_000_000 + maxNative) / 2)
    scrollTo(grid.scroller, midDrag)
    frames.runAll()

    expect(grid.scroller.scrollTop).toBe(midDrag)
    expect(grid.virtualizer.getRange().rows.start).toBeGreaterThan(3_500_000)
    expect(grid.virtualizer.getRange().rows.end).toBeLessThan(4_000_000)

    // Finish dragging to the bottom: reaches the last row without bouncing.
    scrollTo(grid.scroller, maxNative)
    frames.runAll()
    expect(grid.scroller.scrollTop).toBe(maxNative)
    expect(grid.virtualizer.getRange().rows.end).toBe(5_000_000)
  })

  it('resumes 1:1 wheel paging cleanly after releasing a drag in a jump zone', () => {
    const grid = setup(5_000_000)

    // Drag into the bottom jump zone (> 11M) and release.
    scrollTo(grid.scroller, 11_100_000)
    frames.run()
    grid.scroller.dispatchEvent(new Event('scrollend'))
    // Follow-up overscan frame must not yank the thumb after release.
    frames.runAll()
    expect(grid.scroller.scrollTop).toBe(11_100_000)
    const logicalBeforeWheel = renderedRowsOnScreen(grid).logicalScroll

    // Now wheel down: 1:1 paging takes over and silently rebases to 2M without
    // shifting rows on screen.
    grid.scroller.dispatchEvent(new Event('wheel'))
    scrollTo(grid.scroller, 11_100_200)
    frames.runAll()

    expect(grid.scroller.scrollTop).toBe(2_000_000)
    expect(renderedRowsOnScreen(grid).logicalScroll).toBeCloseTo(
      logicalBeforeWheel + 200,
      0,
    )
  })

  it.each([
    ['start', 0],
    ['center', (BODY_HEIGHT - ROW_HEIGHT) / 2],
    ['end', BODY_HEIGHT - ROW_HEIGHT],
  ] as const)(
    'scrollToRow puts the row at the %s, past the native limit',
    (align, expectedTop) => {
      const grid = setup(2_000_000)
      const row = 1_250_000
      grid.virtualizer.scrollToRow(row, align)
      frames.runAll()

      const range = grid.virtualizer.getRange().rows
      expect(row).toBeGreaterThanOrEqual(range.start)
      expect(row).toBeLessThan(range.end)
      const rowTop =
        renderedRowsOnScreen(grid).top + (row - range.start) * ROW_HEIGHT
      expect(rowTop).toBe(expectedTop)
    },
  )

  it('scrollToRow clamps the index', () => {
    const grid = setup(2_000_000)
    grid.virtualizer.scrollToRow(1e12)
    frames.runAll()
    expect(grid.virtualizer.getRange().rows.end).toBe(2_000_000)

    grid.virtualizer.scrollToRow(-5)
    frames.runAll()
    expect(grid.scroller.scrollTop).toBe(0)
    expect(grid.virtualizer.getRange().rows.start).toBe(0)
  })

  it('moves back into range when the rows shrink', () => {
    const grid = setup(2_000_000)
    grid.virtualizer.scrollToRow(1_999_999)
    frames.runAll()

    grid.virtualizer.setOptions({
      ...grid.options,
      rows: fixedSizeAxis(100, ROW_HEIGHT),
    })
    frames.runAll()

    const range = grid.virtualizer.getRange().rows
    expect(range.end).toBe(100)
    expect(grid.content.style.height).toBe('3200px')
    expect(px(grid.spacer.style.height)).toBe(range.start * ROW_HEIGHT)
  })

  it('re-measures when the scroller is resized', () => {
    const grid = setup(1000, 0)
    expect(grid.virtualizer.getRange().rows.end).toBe(19)

    size.height = 1036
    window.dispatchEvent(new Event('resize'))
    frames.runAll()
    // 1000 px below the header: rows 0-31.
    expect(grid.virtualizer.getRange().rows.end).toBe(32)
  })

  it('pauses pointer events while scrolling', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const grid = setup(1000)

    scrollTo(grid.scroller, 100)
    expect(grid.block.style.pointerEvents).toBe('none')
    vi.advanceTimersByTime(100)
    scrollTo(grid.scroller, 200)
    vi.advanceTimersByTime(100)
    expect(grid.block.style.pointerEvents).toBe('none')
    vi.advanceTimersByTime(20)
    expect(grid.block.style.pointerEvents).toBe('')
  })

  it('resumes pointer events immediately on scrollend', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const grid = setup(1000)

    scrollTo(grid.scroller, 100)
    expect(grid.block.style.pointerEvents).toBe('none')
    grid.scroller.dispatchEvent(new Event('scrollend'))
    expect(grid.block.style.pointerEvents).toBe('')
  })

  it('stops following the scroller after disconnecting', () => {
    const grid = setup(1000)
    grid.disconnect()
    scrollTo(grid.scroller, 500)
    expect(frames.pending).toBe(0)
  })
})

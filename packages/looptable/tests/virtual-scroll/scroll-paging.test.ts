import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PAGING_LIMITS,
  FIREFOX_PAGING_LIMITS,
  createScrollPaging,
  mapScrollbarDrag,
} from '../../src/virtual-scroll/scroll-paging'
import type { ScrollPaging } from '../../src/virtual-scroll/scroll-paging'
import {
  DEFAULT_SCROLL_REBASE,
  FIREFOX_SCROLL_REBASE,
  PierrePagedScroll,
} from '../pierre/code-view-paged-scroll'
import { createRandom } from '../random'

const PRESETS = [
  {
    name: 'default',
    limits: DEFAULT_PAGING_LIMITS,
    pierre: DEFAULT_SCROLL_REBASE,
  },
  {
    name: 'firefox',
    limits: FIREFOX_PAGING_LIMITS,
    pierre: FIREFOX_SCROLL_REBASE,
  },
]
const PIXEL_RATIOS = [1, 1.25, 1.5, 2, 3]

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

describe('createScrollPaging', () => {
  it('is off for content the browser can scroll', () => {
    const paging = createScrollPaging({
      contentSize: 1_000_000,
      viewportSize: 800,
    })
    expect(paging.enabled).toBe(false)
    expect(paging.nativeSize).toBe(1_000_000)
    expect(paging.maxOffset).toBe(0)
    expect(paging.resolve(5000, 0)).toEqual({ nativeScroll: 5000, offset: 0 })
    expect(paging.toLogical(5000, 0)).toBe(5000)
    expect(paging.toNative(5000, 0)).toBe(5000)
  })

  it('caps the native area for very tall content', () => {
    // 2 million rows of 32 px.
    const paging = createScrollPaging({
      contentSize: 64_000_000,
      viewportSize: 800,
    })
    expect(paging.enabled).toBe(true)
    expect(paging.nativeSize).toBe(12_000_000)
    expect(paging.maxScroll).toBe(63_999_200)
    expect(paging.maxOffset).toBe(63_999_200 - (12_000_000 - 800))
  })

  describe('with paging on', () => {
    const paging = createScrollPaging({
      contentSize: 64_000_000,
      viewportSize: 800,
    })

    it('converts between native and logical positions', () => {
      expect(paging.toLogical(5_000_000, 30_000_000)).toBe(35_000_000)
      expect(paging.toNative(35_000_000, 30_000_000)).toBe(5_000_000)
    })

    it('keeps the offset outside the jump zones', () => {
      expect(paging.resolve(35_000_000, 30_000_000)).toEqual({
        nativeScroll: 5_000_000,
        offset: 30_000_000,
      })
    })

    it('after scrolling down into the bottom zone, moves the native position to 2M px from the top', () => {
      expect(paging.resolve(11_500_000, 0)).toEqual({
        nativeScroll: 2_000_000,
        offset: 9_500_000,
      })
    })

    it('after scrolling up into the top zone, moves the native position to 2M px from the bottom', () => {
      expect(paging.resolve(20_500_000, 20_000_000)).toEqual({
        nativeScroll: 10_000_000,
        offset: 10_500_000,
      })
    })

    it('does not jump in the top zone when already at the start', () => {
      expect(paging.resolve(500_000, 0)).toEqual({
        nativeScroll: 500_000,
        offset: 0,
      })
    })

    it('does not jump in the bottom zone when already at the end', () => {
      const end = paging.resolve(paging.maxScroll, paging.maxOffset)
      expect(end).toEqual({
        nativeScroll: paging.nativeSize - 800,
        offset: paging.maxOffset,
      })
    })

    it('reaches the end in one jump from anywhere', () => {
      expect(paging.resolve(paging.maxScroll, 0)).toEqual({
        nativeScroll: paging.nativeSize - 800,
        offset: paging.maxOffset,
      })
    })
  })

  it('matches Pierre on random inputs', () => {
    const random = createRandom(5)
    for (let run = 0; run < 5000; run++) {
      const preset = random.pick(PRESETS)
      const devicePixelRatio = random.pick(PIXEL_RATIOS)
      const viewportSize = random.int(50, 3000)
      const contentSize =
        random.next() < 0.3 ? random.int(0, 20_000_000) : random.float(0, 2e9)

      const ours = createScrollPaging({
        contentSize,
        viewportSize,
        limits: preset.limits,
        devicePixelRatio,
      })
      const pierre = new PierrePagedScroll(
        contentSize,
        viewportSize,
        preset.pierre,
        devicePixelRatio,
      )
      expect(ours.enabled).toBe(pierre.shouldRebase())
      expect(ours.nativeSize).toBe(pierre.pagedScrollHeight())
      expect(ours.maxOffset).toBe(pierre.maxPageOffset())

      for (let probe = 0; probe < 20; probe++) {
        // Mostly valid offsets, sometimes stale ones from an older geometry.
        const offset =
          random.next() < 0.1
            ? random.float(-1e6, ours.maxOffset + 1e6)
            : random.float(0, ours.maxOffset)
        // Mostly positions near the current native area, where the jump zones
        // are; sometimes anywhere, like a programmatic scroll.
        const logical =
          random.next() < 0.7
            ? offset + random.float(-2000, ours.nativeSize + 2000)
            : random.float(-1000, ours.maxScroll + 1000)

        pierre.scrollPageOffset = offset
        const expected = pierre.resolve(logical)
        expect(ours.resolve(logical, offset)).toEqual({
          nativeScroll: expected.pagedScrollTop,
          offset: expected.scrollPageOffset,
        })

        if (offset >= 0 && offset <= ours.maxOffset) {
          const native = random.float(0, ours.nativeSize)
          expect(ours.toLogical(native, offset)).toBe(
            pierre.logicalScrollTop(native),
          )
          expect(ours.toNative(logical, offset)).toBe(pierre.layoutTop(logical))
        }
      }
    }
  })

  it('can show any position, starting from any offset', () => {
    const random = createRandom(6)
    for (let run = 0; run < 20_000; run++) {
      const devicePixelRatio = random.pick(PIXEL_RATIOS)
      const viewportSize = random.int(50, 3000)
      const paging = createScrollPaging({
        contentSize: random.float(0, 2e9),
        viewportSize,
        limits: random.pick(PRESETS).limits,
        devicePixelRatio,
      })
      const maxNativeScroll = Math.max(paging.nativeSize - viewportSize, 0)
      const target = random.float(0, paging.maxScroll)

      const { nativeScroll, offset } = paging.resolve(
        target,
        random.float(0, paging.maxOffset),
      )
      expect(nativeScroll).toBeGreaterThanOrEqual(0)
      expect(nativeScroll).toBeLessThanOrEqual(
        maxNativeScroll + 1 / devicePixelRatio,
      )
      expect(offset).toBeGreaterThanOrEqual(0)
      expect(offset).toBeLessThanOrEqual(paging.maxOffset)
      expect(
        Math.abs(paging.toLogical(nativeScroll, offset) - target),
      ).toBeLessThanOrEqual(1 / devicePixelRatio)
    }
  })

  /**
   * Scrolls the way a user does, with the browser clamping the native
   * position and the table applying every jump, and checks that jumps happen
   * only in the jump zones and never move the content.
   */
  function sweep(
    paging: ScrollPaging,
    viewportSize: number,
    direction: 1 | -1,
    start: { nativeScroll: number; offset: number },
    devicePixelRatio: number,
    seed: number,
  ) {
    const random = createRandom(seed)
    const limits = DEFAULT_PAGING_LIMITS
    const maxNativeScroll = paging.nativeSize - viewportSize
    let { nativeScroll, offset } = start
    let logical = paging.toLogical(nativeScroll, offset)
    let jumps = 0

    const done = () =>
      direction === 1 ? logical >= paging.maxScroll - 1 : logical <= 1
    for (let step = 0; step < 100_000 && !done(); step++) {
      // Wheel ticks, trackpad flings and scrollbar drags.
      const delta = random.pick([100, 2_000, 150_000]) * random.next()
      nativeScroll = clamp(nativeScroll + direction * delta, 0, maxNativeScroll)
      logical = paging.toLogical(nativeScroll, offset)

      const next = paging.resolve(logical, offset)
      if (next.offset !== offset) {
        jumps++
        if (direction === 1) {
          expect(nativeScroll).toBeGreaterThan(
            limits.nativeSize - limits.jumpZone,
          )
        } else {
          expect(nativeScroll).toBeLessThan(limits.jumpZone)
        }
        // The row at the top of the viewport stays where it is on screen.
        const row = Math.floor(logical / 32) * 32
        const before = paging.toNative(row, offset) - nativeScroll
        const after = paging.toNative(row, next.offset) - next.nativeScroll
        expect(Math.abs(after - before)).toBeLessThanOrEqual(
          1 / devicePixelRatio,
        )
        expect(
          Math.abs(paging.toLogical(next.nativeScroll, next.offset) - logical),
        ).toBeLessThanOrEqual(1 / devicePixelRatio)
      }
      nativeScroll = next.nativeScroll
      offset = next.offset
    }
    expect(done()).toBe(true)
    return { jumps, end: { nativeScroll, offset } }
  }

  it.each(PIXEL_RATIOS)(
    'scrolls 2M rows to the bottom and back to the top (pixel ratio %s)',
    (devicePixelRatio) => {
      const viewportSize = 800
      const paging = createScrollPaging({
        contentSize: 2_000_000 * 32,
        viewportSize,
        devicePixelRatio,
      })
      const down = sweep(
        paging,
        viewportSize,
        1,
        { nativeScroll: 0, offset: 0 },
        devicePixelRatio,
        7,
      )
      expect(down.jumps).toBeGreaterThan(0)
      expect(down.end.offset).toBe(paging.maxOffset)

      const up = sweep(paging, viewportSize, -1, down.end, devicePixelRatio, 8)
      expect(up.jumps).toBeGreaterThan(0)
      expect(up.end.offset).toBe(0)
    },
  )
})

describe('mapScrollbarDrag', () => {
  it('maps from 0 to maxScroll proportionally when starting at the top', () => {
    const maxNative = 12_000_000
    const maxScroll = 170_000_000
    const anchor = { native: 0, logical: 0 }

    expect(mapScrollbarDrag(0, maxNative, maxScroll, anchor)).toBe(0)
    expect(mapScrollbarDrag(6_000_000, maxNative, maxScroll, anchor)).toBe(
      85_000_000,
    )
    expect(mapScrollbarDrag(maxNative, maxNative, maxScroll, anchor)).toBe(
      maxScroll,
    )
  })

  it('interpolates piecewise-linearly from a mid-table anchor without clamping offset', () => {
    const maxNative = 12_000_000
    const maxScroll = 170_000_000
    const maxOffset = maxScroll - maxNative
    const anchor = { native: 2_000_000, logical: 85_000_000 }

    expect(mapScrollbarDrag(anchor.native, maxNative, maxScroll, anchor)).toBe(
      anchor.logical,
    )
    expect(mapScrollbarDrag(0, maxNative, maxScroll, anchor)).toBe(0)
    expect(mapScrollbarDrag(maxNative, maxNative, maxScroll, anchor)).toBe(
      maxScroll,
    )

    // For every native position, logical - native stays inside [0, maxOffset].
    let prev = -1
    for (let native = 0; native <= maxNative; native += 500_000) {
      const logical = mapScrollbarDrag(native, maxNative, maxScroll, anchor)
      expect(logical).toBeGreaterThanOrEqual(prev)
      expect(logical - native).toBeGreaterThanOrEqual(0)
      expect(logical - native).toBeLessThanOrEqual(maxOffset)
      prev = logical
    }
  })
})

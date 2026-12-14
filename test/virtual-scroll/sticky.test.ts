import { describe, expect, it } from 'vitest'
import { stickyInset } from '../../src/virtual-scroll/sticky'
import { createRandom } from '../random'

/**
 * Where a `position: sticky` element ends up along one axis, with the same
 * inset on both edges, as the CSS spec places it: pushed up so its end is at
 * least `inset` from the scrollport's end, then down so its start is at least
 * `inset` from the scrollport's start. When both apply, the start wins.
 * (The containing block's limits are left out; they don't matter here.)
 */
function stickyPosition(options: {
  flowStart: number
  size: number
  scroll: number
  scrollport: number
  inset: number
}) {
  const { flowStart, size, scroll, scrollport, inset } = options
  let start = flowStart
  start = Math.min(start, scroll + scrollport - inset - size)
  start = Math.max(start, scroll + inset)
  return start
}

describe('stickyInset', () => {
  it('is the scrollport size minus the block size', () => {
    expect(stickyInset(600, 1000)).toBe(-400)
  })

  it('is smaller by the slack', () => {
    expect(stickyInset(600, 1000, 10)).toBe(-390)
  })

  it('is 0 when the block is not taller than the scrollport', () => {
    expect(stickyInset(600, 400)).toBe(0)
    expect(stickyInset(600, 600)).toBe(0)
    expect(stickyInset(600, 605, 10)).toBe(0)
  })

  it('keeps the scrollport covered wherever the block would scroll to', () => {
    const random = createRandom(3)
    for (let run = 0; run < 10_000; run++) {
      const scrollport = random.int(100, 2000)
      const slack = random.int(0, 40)
      const size = random.int(scrollport + slack, scrollport * 3)
      const scroll = random.float(0, 1e7)
      // Anywhere, including far away: JavaScript may lag a long way behind.
      const flowStart = scroll + random.float(-5 * size, 5 * size)
      const inset = stickyInset(scrollport, size, slack)

      const start = stickyPosition({
        flowStart,
        size,
        scroll,
        scrollport,
        inset,
      })
      expect(start).toBeLessThanOrEqual(scroll)
      expect(start + size).toBeGreaterThanOrEqual(scroll + scrollport)
    }
  })

  it('leaves the block where it is while it covers the scrollport with the slack to spare', () => {
    const random = createRandom(4)
    for (let run = 0; run < 10_000; run++) {
      const scrollport = random.int(100, 2000)
      const slack = random.int(0, 40)
      const size = random.int(scrollport + 2 * slack + 2, scrollport * 3)
      const scroll = random.float(0, 1e7)
      const inset = stickyInset(scrollport, size, slack)
      // In-flow starts at which the block covers the scrollport with `slack`
      // px to spare on both sides (and 1 px more, to stay clear of rounding).
      const flowStart = random.float(
        scroll + scrollport + slack - size + 1,
        scroll - slack - 1,
      )

      expect(
        stickyPosition({ flowStart, size, scroll, scrollport, inset }),
      ).toBe(flowStart)
    }
  })
})

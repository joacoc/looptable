import { describe, expect, it } from 'vitest'
import { fixedSizeAxis, variableSizeAxis } from '../../src/virtual-scroll/axis'
import type { Axis } from '../../src/virtual-scroll/axis'
import { renderRange } from '../../src/virtual-scroll/render-range'
import { createRandom } from '../random'

describe('renderRange', () => {
  const rows = fixedSizeAxis(1000, 32)

  it('includes every row that overlaps the viewport', () => {
    // Viewport 100..400 px: row 3 (96..128) through row 12 (384..416).
    expect(
      renderRange(rows, { scroll: 100, viewport: 300, overscan: 0 }),
    ).toEqual({ start: 3, end: 13 })
  })

  it('leaves out a row that starts exactly at the end of the area', () => {
    // Viewport 0..320 px is exactly rows 0..9; row 10 starts at 320.
    expect(
      renderRange(rows, { scroll: 0, viewport: 320, overscan: 0 }),
    ).toEqual({
      start: 0,
      end: 10,
    })
  })

  it('extends the area by the overscan on both sides', () => {
    expect(
      renderRange(rows, { scroll: 3200, viewport: 320, overscan: 64 }),
    ).toEqual({ start: 98, end: 112 })
  })

  it('stops at the start and end of the axis', () => {
    expect(
      renderRange(rows, { scroll: 0, viewport: 320, overscan: 500 }),
    ).toEqual({ start: 0, end: 26 })
    expect(
      renderRange(rows, {
        scroll: rows.size - 320,
        viewport: 320,
        overscan: 500,
      }),
    ).toEqual({ start: 974, end: 1000 })
  })

  it('returns an empty range for an empty axis', () => {
    expect(
      renderRange(fixedSizeAxis(0, 32), {
        scroll: 0,
        viewport: 500,
        overscan: 100,
      }),
    ).toEqual({ start: 0, end: 0 })
  })

  it('returns exactly the items overlapping the area, on random axes', () => {
    const random = createRandom(2)
    for (let run = 0; run < 2000; run++) {
      const axis: Axis =
        random.next() < 0.5
          ? fixedSizeAxis(random.int(1, 500), random.int(1, 80))
          : variableSizeAxis(
              Array.from({ length: random.int(1, 200) }, () =>
                random.int(1, 400),
              ),
            )
      const viewport = random.int(1, 2000)
      const overscan = random.int(0, 600)
      const scroll = random.float(0, Math.max(axis.size - viewport, 0))

      const from = Math.max(scroll - overscan, 0)
      const to = Math.min(scroll + viewport + overscan, axis.size)
      const overlapping: number[] = []
      for (let i = 0; i < axis.count; i++) {
        if (axis.start(i) < to && axis.start(i + 1) > from) overlapping.push(i)
      }

      expect(renderRange(axis, { scroll, viewport, overscan })).toEqual({
        start: overlapping[0],
        end: overlapping[overlapping.length - 1] + 1,
      })
    }
  })
})

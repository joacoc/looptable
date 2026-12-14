import { describe, expect, it } from 'vitest'
import { fixedSizeAxis, variableSizeAxis } from '../../src/virtual-scroll/axis'
import { createRandom } from '../random'

describe('fixedSizeAxis', () => {
  const rows = fixedSizeAxis(10, 32)

  it('computes size and starts', () => {
    expect(rows.count).toBe(10)
    expect(rows.size).toBe(320)
    expect(rows.start(0)).toBe(0)
    expect(rows.start(3)).toBe(96)
    expect(rows.start(10)).toBe(320)
  })

  it('clamps indexes outside [0, count]', () => {
    expect(rows.start(-5)).toBe(0)
    expect(rows.start(99)).toBe(320)
  })

  it('finds the item containing a position', () => {
    expect(rows.indexAt(0)).toBe(0)
    expect(rows.indexAt(31.9)).toBe(0)
    expect(rows.indexAt(32)).toBe(1)
    expect(rows.indexAt(319)).toBe(9)
  })

  it('clamps positions outside the axis to the first and last item', () => {
    expect(rows.indexAt(-100)).toBe(0)
    expect(rows.indexAt(320)).toBe(9)
    expect(rows.indexAt(1e9)).toBe(9)
  })

  it('handles an empty axis', () => {
    const empty = fixedSizeAxis(0, 32)
    expect(empty.size).toBe(0)
    expect(empty.start(0)).toBe(0)
    expect(empty.indexAt(100)).toBe(0)
  })

  it('rejects item sizes that are not positive', () => {
    expect(() => fixedSizeAxis(10, 0)).toThrow(RangeError)
    expect(() => fixedSizeAxis(10, -1)).toThrow(RangeError)
    expect(() => fixedSizeAxis(10, Number.NaN)).toThrow(RangeError)
  })
})

describe('variableSizeAxis', () => {
  it('computes size and starts', () => {
    const columns = variableSizeAxis([100, 50, 200])
    expect(columns.size).toBe(350)
    expect([0, 1, 2, 3].map(columns.start)).toEqual([0, 100, 150, 350])
  })

  it('finds the item containing a position', () => {
    const columns = variableSizeAxis([100, 50, 200])
    expect(columns.indexAt(0)).toBe(0)
    expect(columns.indexAt(99)).toBe(0)
    expect(columns.indexAt(100)).toBe(1)
    expect(columns.indexAt(149)).toBe(1)
    expect(columns.indexAt(150)).toBe(2)
    expect(columns.indexAt(-1)).toBe(0)
    expect(columns.indexAt(1000)).toBe(2)
  })

  it('skips zero-size items', () => {
    const columns = variableSizeAxis([100, 0, 0, 50])
    expect(columns.indexAt(100)).toBe(3)
  })

  it('handles an empty axis', () => {
    const empty = variableSizeAxis([])
    expect(empty.size).toBe(0)
    expect(empty.indexAt(10)).toBe(0)
  })

  it('agrees with a linear scan on random sizes', () => {
    const random = createRandom(1)
    for (let run = 0; run < 200; run++) {
      const sizes = Array.from({ length: random.int(1, 60) }, () =>
        random.int(0, 300),
      )
      const axis = variableSizeAxis(sizes)
      for (let probe = 0; probe < 50; probe++) {
        const position = random.float(-50, axis.size + 50)
        let expected = 0
        let start = 0
        for (let i = 0; i < sizes.length; i++) {
          if (start <= position) expected = i
          start += sizes[i]
        }
        expect(axis.indexAt(position)).toBe(expected)
      }
    }
  })
})

import { describe, expect, it } from 'vitest'
import {
  DEFAULT_COLUMN_WIDTH,
  DEFAULT_MAX_COLUMN_WIDTH,
  DEFAULT_MIN_COLUMN_WIDTH,
  readColumnSpec,
  resolveColumn,
  resolveColumns,
  sameColumnSpecs,
} from '../../src/columns'

describe('resolveColumn', () => {
  it('fills in the defaults', () => {
    expect(resolveColumn({}, 3, undefined, true)).toEqual({
      index: 3,
      width: DEFAULT_COLUMN_WIDTH,
      minWidth: DEFAULT_MIN_COLUMN_WIDTH,
      maxWidth: DEFAULT_MAX_COLUMN_WIDTH,
      resizable: true,
    })
  })

  it('prefers a dragged width to the declared one', () => {
    expect(resolveColumn({ width: 200 }, 0, 260, true).width).toBe(260)
  })

  it('keeps the width within the limits', () => {
    expect(resolveColumn({ width: 10 }, 0, undefined, true).width).toBe(48)
    expect(
      resolveColumn({ width: 500, maxWidth: 300 }, 0, undefined, true).width,
    ).toBe(300)
  })

  it('lets a column override the table-wide resizable setting', () => {
    expect(
      resolveColumn({ resizable: false }, 0, undefined, true).resizable,
    ).toBe(false)
    expect(resolveColumn({}, 0, undefined, false).resizable).toBe(false)
  })
})

describe('readColumnSpec', () => {
  it('reads the column props of an element, and nothing else', () => {
    const element = (
      <div
        {...{ width: 120, minWidth: 60, resizable: false }}
        className="ignored"
      />
    )
    expect(readColumnSpec(element)).toEqual({
      width: 120,
      flex: undefined,
      minWidth: 60,
      maxWidth: undefined,
      resizable: false,
    })
  })

  it('returns an empty spec for text and empty children', () => {
    expect(readColumnSpec('Name')).toEqual({})
    expect(readColumnSpec(null)).toEqual({})
  })
})

describe('sameColumnSpecs', () => {
  it('compares the column props one by one', () => {
    expect(sameColumnSpecs([{ width: 1 }], [{ width: 1 }])).toBe(true)
    expect(sameColumnSpecs([{ width: 1 }], [{ width: 2 }])).toBe(false)
    expect(sameColumnSpecs([{ flex: 1 }], [{ flex: 2 }])).toBe(false)
    expect(sameColumnSpecs([{}], [{}, {}])).toBe(false)
  })
})

describe('resolveColumns', () => {
  it('distributes viewport width equally across unsized columns', () => {
    const cols = resolveColumns([{}, {}, {}], {}, true, 800)
    expect(cols.map((c) => c.width)).toEqual([267, 267, 266])
  })

  it('keeps fixed widths fixed and flexes remaining unsized columns', () => {
    const cols = resolveColumns(
      [{ width: 80 }, {}, { flex: 2 }],
      {},
      true,
      680,
    )
    expect(cols.map((c) => c.width)).toEqual([80, 200, 400])
  })

  it('respects the 140px default floor and explicit minWidth / maxWidth when flexing', () => {
    const narrow = resolveColumns([{}, {}, {}], {}, true, 300)
    expect(narrow.map((c) => c.width)).toEqual([140, 140, 140])

    const explicitMin = resolveColumns(
      [{ minWidth: 80 }, { minWidth: 80 }, { minWidth: 80 }],
      {},
      true,
      300,
    )
    expect(explicitMin.map((c) => c.width)).toEqual([100, 100, 100])

    const capped = resolveColumns([{ maxWidth: 200 }, {}], {}, true, 700)
    expect(capped.map((c) => c.width)).toEqual([200, 500])
  })

  it('locks a dragged flex column to its resized width', () => {
    const cols = resolveColumns([{}, {}], { 0: 250 }, true, 800)
    expect(cols.map((c) => c.width)).toEqual([250, 550])
  })

  it('falls back to default widths before viewportWidth is measured', () => {
    const cols = resolveColumns([{}, { width: 200 }], {}, true, 0)
    expect(cols.map((c) => c.width)).toEqual([DEFAULT_COLUMN_WIDTH, 200])
  })
})

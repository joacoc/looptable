/** What both tables show, with the same sizes. */

export const ROW_HEIGHT = 32
export const HEADER_HEIGHT = 36
export const COLUMN_WIDTH = 120
export const COLUMN_COUNT = 40
/**
 * Both tables render about this many px beyond the viewport. This table takes
 * px; TanStack Virtual takes items, so it gets the equivalent item count.
 */
export const OVERSCAN_PX = 200

export const COLUMNS = Array.from({ length: COLUMN_COUNT }, (_, i) => i)

const WORDS = [
  'amber',
  'basalt',
  'cedar',
  'delta',
  'ember',
  'fjord',
  'granite',
  'harbor',
  'indigo',
  'juniper',
  'kelp',
  'lumen',
  'meadow',
  'nimbus',
  'onyx',
  'prairie',
]

/** Cell text, computed when asked for: the same for both tables. */
export function cellText(row: number, column: number): string {
  if (column === 0) return String(row)
  const n = (row * 7919 + column * 104_729) % 100_003
  return `${WORDS[n % WORDS.length]} ${n}`
}

export const columnTitle = (column: number) => `Column ${column}`

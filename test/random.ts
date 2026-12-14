/**
 * A seeded random number generator (mulberry32), so randomized tests fail the
 * same way every time they are run.
 */
export function createRandom(seed: number) {
  let state = seed >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    /** A float in [0, 1). */
    next,
    /** An integer in [min, max]. */
    int: (min: number, max: number) =>
      min + Math.floor(next() * (max - min + 1)),
    /** A float in [min, max). */
    float: (min: number, max: number) => min + next() * (max - min),
    pick: <T>(items: readonly T[]): T =>
      items[Math.floor(next() * items.length)],
  }
}

export type Random = ReturnType<typeof createRandom>

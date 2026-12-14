import type { FrameClock } from './frames'
import type { GridHandle } from './grid'
import { rowIsAtTop } from './measure'
import type { DrivenScenario, Recording } from './protocol'

/** Fast trackpad fling: px per frame. */
const FLING_STEP = 2400
const FLING_FRAMES = 120
/** Scrollbar drag from top to bottom, in this many frames. */
const DRAG_FRAMES = 120
/** Horizontal trackpad scroll: px per frame. */
const HORIZONTAL_STEP = 80
const JUMPS = 40
/** Frames to wait for a jump's target row before counting it as missed. */
const JUMP_PATIENCE = 10

export interface ScenarioContext {
  clock: FrameClock
  grid: GridHandle
  rowCount: number
}

/**
 * Scrolls one input per frame, as a user would, and records every frame.
 * Each input is given after a paint, so it lands in the next frame.
 */
export async function runScenario(
  scenario: DrivenScenario,
  context: ScenarioContext,
): Promise<Recording> {
  const { clock, grid, rowCount } = context
  const scroller = grid.scroller

  switch (scenario) {
    case 'fling':
      await scrollToStart(context, 0)
      return record(clock, FLING_FRAMES, () => {
        scroller.scrollTop += FLING_STEP
      })

    case 'drag': {
      // A scrollbar drag sets the native scroll position, whatever the
      // table does with it.
      await scrollToStart(context, 0)
      const max = scroller.scrollHeight - scroller.clientHeight
      return record(clock, DRAG_FRAMES, (step) => {
        scroller.scrollTop = Math.round((max * step) / DRAG_FRAMES)
      })
    }

    case 'horizontal': {
      await scrollToStart(context, Math.floor(rowCount / 2))
      const max = scroller.scrollWidth - scroller.clientWidth
      const frames = Math.ceil(max / HORIZONTAL_STEP)
      return record(clock, frames, (step) => {
        scroller.scrollLeft = Math.round((max * step) / frames)
      })
    }

    case 'jump': {
      await scrollToStart(context, 0)
      const random = mulberry32(1)
      // Leave room below each target, so it can be at the top.
      const targets = Array.from({ length: JUMPS }, () =>
        Math.floor(random() * Math.max(rowCount - 100, 1)),
      )
      clock.startRecording()
      const jumps: Array<number | null> = []
      for (const target of targets) {
        await clock.afterPaint()
        await clock.input(() => grid.scrollToRow(target))
        let frames: number | null = null
        for (let frame = 1; frame <= JUMP_PATIENCE; frame++) {
          await clock.nextFrame()
          if (rowIsAtTop(grid, target)) {
            frames = frame
            break
          }
        }
        jumps.push(frames)
      }
      await settle(clock)
      return { frames: clock.stopRecording(), jumps }
    }
  }
}

/** Scrolls to `row` and the first column, and waits for the table to settle. */
export async function scrollToStart(
  { clock, grid }: ScenarioContext,
  row: number,
) {
  await clock.afterPaint()
  grid.scrollToRow(row)
  grid.scroller.scrollLeft = 0
  await settle(clock)
}

/** Waits a few frames, for follow-up renders to finish. */
export async function settle(clock: FrameClock, frames = 8) {
  for (let i = 0; i < frames; i++) await clock.afterPaint()
}

async function record(
  clock: FrameClock,
  steps: number,
  input: (step: number) => void,
): Promise<Recording> {
  clock.startRecording()
  for (let step = 1; step <= steps; step++) {
    await clock.afterPaint()
    await clock.input(() => input(step))
  }
  await settle(clock, 3)
  return { frames: clock.stopRecording() }
}

/** Seeded random numbers in [0, 1), so every run jumps to the same rows. */
function mulberry32(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

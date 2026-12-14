/** What the benchmark page exposes, as `window.bench`, to the runner. */

export type Implementation = 'looptable' | 'tanstack'

/** Scenarios the page drives itself, one input per frame. */
export type DrivenScenario = 'fling' | 'drag' | 'horizontal' | 'jump'

/** One frame, measured after layout and just before the browser paints it. */
export interface Frame {
  /**
   * Main-thread ms spent on the frame: from its first scroll event or
   * animation-frame callback to just before paint, plus the input handler
   * that caused it, if any.
   */
  work: number
  /** ms since the previous frame. */
  interval: number
  /** Fraction of the area below the header that no cell covers. */
  blank: number
  /** px between where the rows are drawn and where they belong. */
  stale: number
}

export interface Recording {
  frames: Frame[]
  /**
   * `jump` only: for each jump, how many frames it took until the target
   * row was at the top, or null if it never got there.
   */
  jumps?: Array<number | null>
}

export interface BenchApi {
  /** Median ms between frames while nothing happens. */
  refreshInterval(): Promise<number>
  /**
   * Builds the data the table needs before it mounts: TanStack Table's array
   * of row objects. This package's table needs only the row count. Neither
   * the mount time nor the heap counts it.
   */
  prepare(): Promise<void>
  /**
   * Mounts the table, and resolves with the ms from rendering it to the first
   * frame with the viewport covered.
   */
  mount(): Promise<{ ms: number }>
  /** Scrolls to the last row, and resolves with the last row on screen. */
  reach(): Promise<{ lastVisibleRow: number }>
  run(scenario: DrivenScenario): Promise<Recording>
  /**
   * Scrolls to the top and records frames until `stopRecording`, for input
   * sent from outside the page. With `jank`, the main thread is blocked for
   * 60 ms every 150 ms meanwhile.
   */
  startRecording(options: { jank: boolean }): Promise<void>
  stopRecording(): Promise<Recording>
}

declare global {
  interface Window {
    bench: BenchApi
  }
}

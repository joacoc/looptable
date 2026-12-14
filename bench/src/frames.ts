import type { FrameCheck } from './measure'
import type { Frame } from './protocol'

/**
 * Watches every frame just before the browser paints it.
 *
 * A ResizeObserver callback runs after the frame's scroll events,
 * requestAnimationFrame callbacks, the microtasks they queue (where React
 * commits store updates) and layout, and before paint. Resizing a hidden
 * element in every animation frame makes one run in every frame, so it sees
 * the DOM as the frame will show it.
 */
export class FrameClock {
  private frameStart = Infinity
  private lastFrame = 0
  private inputTime = 0
  private waiters: Array<(frame: Frame) => void> = []
  private recording: Frame[] | null = null

  constructor(private readonly check: () => FrameCheck) {
    const sentinel = document.createElement('div')
    sentinel.style.cssText =
      'position:fixed;top:0;left:0;width:1px;height:1px;visibility:hidden;pointer-events:none'
    document.body.append(sentinel)
    new ResizeObserver(this.beforePaint).observe(sentinel)

    let wide = false
    const tick = () => {
      this.frameStart = Math.min(this.frameStart, performance.now())
      wide = !wide
      sentinel.style.width = wide ? '2px' : '1px'
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)

    // Scroll events are dispatched before animation-frame callbacks. A
    // capturing listener on the document runs before the scroller's own.
    document.addEventListener(
      'scroll',
      () => {
        this.frameStart = Math.min(this.frameStart, performance.now())
      },
      { capture: true, passive: true },
    )
  }

  /** Resolves just before the next paint, with that frame. */
  nextFrame(): Promise<Frame> {
    return new Promise((resolve) => this.waiters.push(resolve))
  }

  /**
   * Resolves after the next frame is painted, so that input given then lands
   * in the frame after, as a user's input between frames would.
   */
  async afterPaint(): Promise<Frame> {
    const frame = await this.nextFrame()
    await nextTask()
    return frame
  }

  /**
   * Runs an input handler, such as setting scrollTop, and counts its time,
   * with the microtasks it queues, towards the next frame's work.
   */
  async input(handler: () => void) {
    const start = performance.now()
    handler()
    await Promise.resolve()
    this.inputTime += performance.now() - start
  }

  startRecording() {
    this.recording = []
  }

  stopRecording(): Frame[] {
    const frames = this.recording ?? []
    this.recording = null
    return frames
  }

  private beforePaint = () => {
    const now = performance.now()
    const start = Math.min(this.frameStart, now)
    const interval = this.lastFrame ? now - this.lastFrame : 0
    this.frameStart = Infinity
    this.lastFrame = now
    if (!this.recording && this.waiters.length === 0) return

    const frame: Frame = {
      work: now - start + this.inputTime,
      interval,
      ...this.check(),
    }
    this.inputTime = 0
    this.recording?.push(frame)
    const waiters = this.waiters
    this.waiters = []
    for (const resolve of waiters) resolve(frame)
  }
}

const channel = new MessageChannel()
const queue: Array<() => void> = []
channel.port1.onmessage = () => queue.shift()?.()

/** Resolves in a new task: after the current one, and any paint it ends in. */
export function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    queue.push(resolve)
    channel.port2.postMessage(null)
  })
}

/** Blocks the main thread for `busy` ms every `every` ms, until stopped. */
export function startJank(every: number, busy: number): () => void {
  const timer = setInterval(() => {
    const end = performance.now() + busy
    while (performance.now() < end) {
      // Busy, as a long task in the app would be.
    }
  }, every)
  return () => clearInterval(timer)
}

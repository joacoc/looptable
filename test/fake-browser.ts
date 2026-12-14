import { vi } from 'vitest'

/**
 * jsdom has no layout engine and no animation frames. These helpers fake the
 * parts the virtualizer relies on.
 */

export interface FakeScrollerSize {
  /** The scroller's client size, in px. */
  width: number
  height: number
  /** Height of the sticky header above the content, in px. */
  headerHeight: number
  /** Width of the content (all columns), in px. Default: the content's style width. */
  contentWidth?: number
  /** Finds the content element. Default `[data-content]`. */
  contentSelector?: string
}

/**
 * Gives `scroller` a client size, and scroll positions that are clamped to
 * the scrollable range the way a browser clamps them, including when the
 * content shrinks. The content height is read from the content element's
 * style, where the virtualizer sets it.
 */
export function fakeScrollerLayout(
  scroller: HTMLElement,
  size: FakeScrollerSize,
) {
  let top = 0
  let left = 0
  const content = () =>
    scroller.querySelector<HTMLElement>(
      size.contentSelector ?? '[data-content]',
    )
  const contentHeight = () => parseFloat(content()?.style.height || '0')
  const contentWidth = () =>
    size.contentWidth ?? parseFloat(content()?.style.width || '0')
  const maxTop = () =>
    Math.max(size.headerHeight + contentHeight() - size.height, 0)
  const maxLeft = () => Math.max(contentWidth() - size.width, 0)
  const clamp = (value: number, max: number) =>
    Math.min(Math.max(value, 0), max)

  Object.defineProperties(scroller, {
    clientWidth: { configurable: true, get: () => size.width },
    clientHeight: { configurable: true, get: () => size.height },
    scrollTop: {
      configurable: true,
      get: () => (top = clamp(top, maxTop())),
      set: (value: number) => {
        top = clamp(value, maxTop())
      },
    },
    scrollLeft: {
      configurable: true,
      get: () => (left = clamp(left, maxLeft())),
      set: (value: number) => {
        left = clamp(value, maxLeft())
      },
    },
  })
}

/** Builds the DOM structure from grid-virtualizer.ts, with a fake layout. */
export function createFakeGrid(size: FakeScrollerSize) {
  const scroller = document.createElement('div')
  const header = document.createElement('div')
  const content = document.createElement('div')
  const spacer = document.createElement('div')
  const horizontalSpacer = document.createElement('div')
  const block = document.createElement('div')
  content.dataset.content = ''
  content.append(spacer, horizontalSpacer, block)
  scroller.append(header, content)
  document.body.append(scroller)
  fakeScrollerLayout(scroller, size)

  return {
    scroller,
    content,
    spacer,
    horizontalSpacer,
    block,
    elements: {
      scroller: { current: scroller },
      content: { current: content },
      spacer: { current: spacer },
      horizontalSpacer: { current: horizontalSpacer },
      block: { current: block },
    },
  }
}

/** Sets the scroll position and fires a scroll event, as user scrolling does. */
export function scrollTo(scroller: HTMLElement, top: number, left?: number) {
  scroller.scrollTop = top
  if (left !== undefined) scroller.scrollLeft = left
  scroller.dispatchEvent(new Event('scroll'))
}

/** Replaces requestAnimationFrame with a queue that tests run by hand. */
export function installAnimationFrames() {
  let queue = new Map<number, FrameRequestCallback>()
  let nextId = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    queue.set(++nextId, callback)
    return nextId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queue.delete(id)
  })
  return {
    get pending() {
      return queue.size
    },
    /** Runs the callbacks queued so far, as one animation frame does. */
    run() {
      const callbacks = queue
      queue = new Map()
      for (const callback of callbacks.values()) callback(performance.now())
    },
    /** Runs frames until none are queued. */
    runAll() {
      for (let i = 0; i < 100 && queue.size > 0; i++) this.run()
    },
  }
}

/** Number value of a px style, such as `-36px`. */
export const px = (value: string) => parseFloat(value)

/**
 * jsdom has no PointerEvent. A MouseEvent with a pointer id is enough for the
 * table, and lets testing-library's pointer events keep their coordinates.
 */
export function installPointerEvents() {
  if (typeof window.PointerEvent !== 'undefined') return
  class PointerEvent extends MouseEvent {
    readonly pointerId: number
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 1
    }
  }
  vi.stubGlobal('PointerEvent', PointerEvent)
}

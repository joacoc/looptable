import type { Axis } from '../virtual-scroll/axis'
import { renderRange } from '../virtual-scroll/render-range'
import type { IndexRange } from '../virtual-scroll/render-range'
import {
  DEFAULT_PAGING_LIMITS,
  FIREFOX_PAGING_LIMITS,
  createScrollPaging,
  mapScrollbarDrag,
} from '../virtual-scroll/scroll-paging'
import type {
  DragAnchor,
  ScrollPaging,
  ScrollPagingLimits,
} from '../virtual-scroll/scroll-paging'
import { stickyInset } from '../virtual-scroll/sticky'

/**
 * Keeps a scrolling grid's DOM down to the rows and columns in view.
 *
 * GridVirtualizer reads the scroll position, decides which rows and columns to
 * render, and positions them. It doesn't render cells: the caller subscribes,
 * renders `getRange()`, and calls `layout()` after each render. React does
 * this through `useGridVirtualizer`.
 *
 * It works on this DOM structure:
 *
 *   headerTrack  optional; detached header track translated horizontally with `scrollLeft`
 *   scroller     overflow: auto; overflow-anchor: none
 *     [header]   fallback if not detached: position: sticky; top: 0
 *     content    height: all rows (capped for huge tables)
 *       spacer            height: the top of the first rendered row
 *       horizontalSpacer  optional; float: left; width: the left of the first rendered column
 *       block             position: sticky; contains the rendered rows
 *
 * The heights of `content` and `spacer`, the width of `horizontalSpacer`, and
 * the insets and width of `block`, are written here.
 *
 * Each scroll event schedules one update for the next animation frame. The
 * update:
 *
 *   1. reads the scroll position and converts it to a logical one, which
 *      differs only in tables too tall to scroll natively
 *      (virtual-scroll/scroll-paging.ts);
 *   2. picks the rows and columns to render (virtual-scroll/render-range.ts), and
 *      notifies subscribers if they changed;
 *   3. jumps the scroll position if it reached a paging jump zone.
 *
 * Between updates the browser scrolls the rendered rows natively. The block is
 * sticky with negative insets (virtual-scroll/sticky.ts), so if an update comes late the
 * viewport shows the last rendered rows, never blank space.
 *
 * Follows the structure of Pierre's `CodeView` (@pierre/diffs, Apache-2.0);
 * see NOTICE.
 */

/** The rows and columns to render. */
export interface GridRange {
  rows: IndexRange
  columns: IndexRange
}

export interface GridVirtualizerOptions {
  rows: Axis
  columns: Axis
  /** Height of the sticky header at the top of the scroller, in px. */
  headerHeight: number
  /** Extra px rendered beyond the viewport on every side. Default 200. */
  overscan?: number
}

/** Anything that holds an element in `current`, such as a React ref. */
export interface ElementRef {
  readonly current: HTMLElement | null
}

/** The elements described above. Read each time they are needed. */
export interface GridElements {
  scroller: ElementRef
  content: ElementRef
  spacer: ElementRef
  /**
   * Optional `float: left` spacer immediately before `block` that offsets it
   * horizontally without `margin-left` (a sticky element's own margin shrinks
   * its sticky containing block and prevents leftward pinning).
   */
  horizontalSpacer?: ElementRef
  /** Empty while there are no rows to render. */
  block: ElementRef
  /** Optional detached header track translated horizontally with `scrollLeft`. */
  headerTrack?: ElementRef
}

export type ScrollAlign = 'start' | 'center' | 'end'

const DEFAULT_OVERSCAN = 200
/**
 * Vertically, one row is used as the sticky slack and as the overscan right
 * after a jump (see `update`). Columns are wide, so a fixed size is used
 * instead of one column.
 */
const COLUMN_STEP = 32
/** Pointer events come back this long after the last scroll event. */
const POINTER_EVENTS_PAUSE_MS = 120
/**
 * Scroll events within this window after a wheel, touch or incremental key
 * input are treated as direct 1:1 scrolling rather than a scrollbar drag.
 */
const DIRECT_INPUT_WINDOW_MS = 120
/** Fallback to end an overlay-scrollbar drag if `scrollend` doesn't fire. */
const DRAG_IDLE_MS = 200

const EMPTY_RANGE: GridRange = {
  rows: { start: 0, end: 0 },
  columns: { start: 0, end: 0 },
}

export class GridVirtualizer {
  private readonly elements: GridElements
  private options: GridVirtualizerOptions
  private readonly listeners = new Set<() => void>()
  private readonly pagingLimits: ScrollPagingLimits = isFirefox()
    ? FIREFOX_PAGING_LIMITS
    : DEFAULT_PAGING_LIMITS

  private range: GridRange = EMPTY_RANGE
  /** Paging offset: logical scrollTop = native scrollTop + offset. */
  private offset = 0
  /** The scroller's client size, in px. */
  private width = 0
  private height = 0
  /**
   * The scroller's measured width exposed for flex column sizing. Updated on
   * initial mount and on ResizeObserver, never synchronously during
   * `setOptions` once measured, so scrollbar toggling from column changes
   * cannot create a synchronous `useLayoutEffect` feedback loop.
   */
  private viewportWidth = 0
  /** Logical scroll position at the last update. */
  private lastScroll: { top: number; left: number } | null = null
  /** Native `scrollTop` at the end of the last update, jump or options change. */
  private lastNativeTop = 0
  /** Last horizontal offset applied to the detached header track. */
  private lastHeaderLeft = -1
  /** Active scrollbar drag anchor, or null during normal 1:1 paged scrolling. */
  private dragAnchor: DragAnchor | null = null
  /** True while a primary press started on the vertical scrollbar gutter. */
  private pointerOnScrollbar = false
  /** Timestamp of the last direct (wheel, touch, incremental key) input. */
  private lastDirectInputAt = -Infinity
  private dragIdleTimer: ReturnType<typeof setTimeout> | undefined
  /** Sticky slack in px, picked at random whenever the range changes. */
  private slack = { rows: 0, columns: 0 }
  private frame = 0
  private pointerTimer: ReturnType<typeof setTimeout> | undefined
  private pointerEventsPaused = false

  constructor(elements: GridElements, options: GridVirtualizerOptions) {
    this.elements = elements
    this.options = options
  }

  /** The rows and columns to render. A new object only when they change. */
  getRange = (): GridRange => this.range

  /** The scroller's measured client width, in px. */
  getViewportWidth = (): number => this.viewportWidth

  /** Calls `listener` whenever `getRange()` changes. Returns an unsubscribe. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Starts following scrolling and resizing. Returns a function that stops. */
  connect(): () => void {
    const scroller = this.elements.scroller.current
    if (!scroller) return () => {}

    const onScroll = () => {
      this.syncHeaderHorizontal()
      this.pausePointerEvents()
      if (this.dragAnchor && !this.pointerOnScrollbar) {
        this.resetDragIdleTimer()
      }
      this.scheduleUpdate()
    }
    const onDirectInput = () => {
      this.lastDirectInputAt = now()
      this.endScrollbarDrag()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      // Home and End jump to the ends of the table; let them map to the true
      // ends instead of staying on the current page.
      if (event.key === 'Home' || event.key === 'End') return
      onDirectInput()
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || event.target !== scroller) return
      const computed = getComputedStyle(scroller)
      const borderLeft = parseFloat(computed.borderLeftWidth) || 0
      const borderRight = parseFloat(computed.borderRightWidth) || 0
      const borderTop = parseFloat(computed.borderTopWidth) || 0
      const scrollbarWidth =
        scroller.offsetWidth - scroller.clientWidth - borderLeft - borderRight
      if (scrollbarWidth <= 0) return
      const rect = scroller.getBoundingClientRect()
      const contentTop = rect.top + borderTop
      if (
        event.clientY < contentTop ||
        event.clientY >= contentTop + scroller.clientHeight
      ) {
        return
      }
      const isRtl = computed.direction === 'rtl'
      const onVerticalScrollbar = isRtl
        ? event.clientX >= rect.left + borderLeft &&
          event.clientX <= rect.left + borderLeft + scrollbarWidth
        : event.clientX >= rect.left + borderLeft + scroller.clientWidth &&
          event.clientX <= rect.right - borderRight
      if (onVerticalScrollbar) {
        this.pointerOnScrollbar = true
      }
    }
    const onPointerUp = () => {
      if (!this.pointerOnScrollbar) return
      this.pointerOnScrollbar = false
      this.endScrollbarDrag()
    }
    const onScrollEnd = () => {
      if (!this.pointerOnScrollbar) this.endScrollbarDrag()
      clearTimeout(this.pointerTimer)
      this.resumePointerEvents()
    }
    // Resize observer callbacks run after layout and before paint, so a
    // resize never paints stale rows.
    const onResize = () => {
      const widthChanged = this.measure(true)
      const rangeChanged = this.update()
      if (widthChanged && !rangeChanged) this.emit()
      this.layout()
    }

    scroller.addEventListener('scroll', onScroll, { passive: true })
    scroller.addEventListener('scrollend', onScrollEnd, { passive: true })
    scroller.addEventListener('wheel', onDirectInput, { passive: true })
    scroller.addEventListener('touchstart', onDirectInput, { passive: true })
    scroller.addEventListener('touchmove', onDirectInput, { passive: true })
    scroller.addEventListener('keydown', onKeyDown, { passive: true })
    scroller.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    window.addEventListener('pointercancel', onPointerUp, { passive: true })
    // Environments without ResizeObserver, such as jsdom, get window resizes.
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(onResize)
    if (observer) observer.observe(scroller)
    else window.addEventListener('resize', onResize)

    return () => {
      scroller.removeEventListener('scroll', onScroll)
      scroller.removeEventListener('scrollend', onScrollEnd)
      scroller.removeEventListener('wheel', onDirectInput)
      scroller.removeEventListener('touchstart', onDirectInput)
      scroller.removeEventListener('touchmove', onDirectInput)
      scroller.removeEventListener('keydown', onKeyDown)
      scroller.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      if (observer) observer.disconnect()
      else window.removeEventListener('resize', onResize)
      cancelAnimationFrame(this.frame)
      this.frame = 0
      clearTimeout(this.pointerTimer)
      this.pointerOnScrollbar = false
      this.endScrollbarDrag()
      this.resumePointerEvents()
    }
  }

  /** Applies new options and recomputes the range right away. */
  setOptions(options: GridVirtualizerOptions) {
    this.options = options
    this.pointerOnScrollbar = false
    this.endScrollbarDrag()
    // Write the content height before measuring: when the table shrinks to
    // fit its rows, the scroller's height follows the content height.
    const content = this.elements.content.current
    if (content) {
      const nextHeight = `${this.paging().nativeSize}px`
      if (content.style.height !== nextHeight) content.style.height = nextHeight
    }
    const widthChanged = this.measure(this.viewportWidth === 0)
    this.lastNativeTop = this.elements.scroller.current?.scrollTop ?? 0
    const rangeChanged = this.update()
    if (widthChanged && !rangeChanged) this.emit()
  }

  /** Positions the rendered rows. Call after every render of the range. */
  layout() {
    this.syncHeaderHorizontal()
    const content = this.elements.content.current
    const spacer = this.elements.spacer.current
    if (!content || !spacer) return
    const { rows, columns } = this.options
    const range = this.range
    const paging = this.paging()

    content.style.height = `${paging.nativeSize}px`
    spacer.style.height = `${paging.toNative(rows.start(range.rows.start), this.offset)}px`

    const block = this.elements.block.current
    if (!block) return
    const blockHeight =
      rows.start(range.rows.end) - rows.start(range.rows.start)
    const blockLeft = columns.start(range.columns.start)
    const blockWidth = Math.min(
      columns.start(range.columns.end) - blockLeft,
      Math.max(columns.size - blockLeft, 0),
    )
    // The header covers the top of the scroller, so the rows must cover only
    // the area below it. `top` keeps the block's bottom edge at or below the
    // scroller's bottom; `bottom` keeps its top edge at or above the header's
    // bottom. Both edges from the scroller's height would leave the block
    // `headerHeight` px too little room, and the browser would push it up
    // whenever less than that is rendered above the viewport, as right after
    // a long jump.
    const slack = this.slack.rows
    block.style.top = `${stickyInset(this.height, blockHeight, slack)}px`
    block.style.bottom = `${stickyInset(this.bodyHeight(), blockHeight, slack)}px`

    const horizontal = `${stickyInset(this.width, blockWidth, this.slack.columns)}px`
    block.style.left = horizontal
    block.style.right = horizontal
    block.style.width = `${blockWidth}px`

    const horizontalSpacer = this.elements.horizontalSpacer?.current
    if (horizontalSpacer) {
      horizontalSpacer.style.width = `${blockLeft}px`
      if (block.style.marginLeft) block.style.marginLeft = ''
    } else {
      block.style.marginLeft = `${blockLeft}px`
    }
  }

  /**
   * Scrolls so that row `index` is at the start, center or end of the area
   * below the header. Works the same way as user scrolling, so it is safe for
   * tables too tall to scroll natively.
   */
  scrollToRow(index: number, align: ScrollAlign = 'start') {
    const scroller = this.elements.scroller.current
    const { rows } = this.options
    if (!scroller || rows.count === 0 || !Number.isFinite(index)) return

    const row = clamp(Math.floor(index), 0, rows.count - 1)
    const rowTop = rows.start(row)
    const rowHeight = rows.start(row + 1) - rowTop
    const viewport = this.bodyHeight()
    const target =
      align === 'start'
        ? rowTop
        : align === 'center'
          ? rowTop - (viewport - rowHeight) / 2
          : rowTop - (viewport - rowHeight)

    const paging = this.paging()
    const page = paging.resolve(clamp(target, 0, paging.maxScroll), this.offset)
    this.pointerOnScrollbar = false
    this.endScrollbarDrag()
    this.offset = page.offset
    this.layout()
    scroller.scrollTop = page.nativeScroll
    this.lastNativeTop = scroller.scrollTop
    this.update()
  }

  /** Reads the scroll position and updates the range. See the top comment. */
  private update(): boolean {
    const scroller = this.elements.scroller.current
    if (!scroller) return false
    const { rows, columns, overscan = DEFAULT_OVERSCAN } = this.options
    const paging = this.paging()
    const viewportHeight = this.bodyHeight()

    const nativeTop = scroller.scrollTop
    const prevNativeTop = this.lastNativeTop
    const nativeDelta = Math.abs(nativeTop - prevNativeTop)
    this.lastNativeTop = nativeTop

    const prevOffset = this.offset
    const dragging =
      paging.enabled &&
      this.isScrollbarDrag(nativeDelta, viewportHeight, paging)

    let top: number
    if (dragging) {
      this.dragAnchor ??= {
        native: prevNativeTop,
        logical: this.lastScroll?.top ?? paging.toLogical(prevNativeTop, prevOffset),
      }
      if (!this.pointerOnScrollbar) this.resetDragIdleTimer()
      top = mapScrollbarDrag(
        nativeTop,
        paging.maxNativeScroll,
        paging.maxScroll,
        this.dragAnchor,
      )
      this.offset = clamp(top - nativeTop, 0, paging.maxOffset)
    } else {
      this.endScrollbarDrag()
      top = paging.toLogical(nativeTop, this.offset)
    }
    const left = scroller.scrollLeft

    // After a long jump, such as a scrollbar drag or scrollToRow, render only
    // the viewport plus one step, so the new position shows as early as
    // possible. The update scheduled at the end adds the overscan.
    const last = this.lastScroll
    const jumpedRows =
      !last || Math.abs(top - last.top) > viewportHeight + 2 * overscan
    const jumpedColumns =
      !last || Math.abs(left - last.left) > this.width + 2 * overscan
    this.lastScroll = { top, left }

    const rangeChanged = this.setRange({
      rows: renderRange(rows, {
        scroll: top,
        viewport: viewportHeight,
        overscan: jumpedRows ? rowStep(rows) : overscan,
      }),
      columns: renderRange(columns, {
        scroll: left,
        viewport: this.width,
        overscan: jumpedColumns ? COLUMN_STEP : overscan,
      }),
    })

    if (dragging) {
      // Keep the spacer in sync with the new offset without writing
      // `scrollTop`, so the dragged scrollbar thumb never jumps back.
      if (this.offset !== prevOffset) this.layout()
    } else if (
      nativeDelta > 0 ||
      !paging.enabled ||
      this.offset > paging.maxOffset
    ) {
      const page = paging.resolve(top, this.offset)
      if (page.offset !== this.offset) {
        // The scroll position reached a jump zone. Move the rendered rows into
        // the new page, and the scroll position by the same amount, before the
        // browser paints.
        this.offset = page.offset
        this.layout()
        scroller.scrollTop = page.nativeScroll
        this.lastNativeTop = scroller.scrollTop
      }
    }

    if (jumpedRows || jumpedColumns) this.scheduleUpdate()
    return rangeChanged
  }

  private isScrollbarDrag(
    nativeDelta: number,
    viewportHeight: number,
    paging: ScrollPaging,
  ): boolean {
    if (this.dragAnchor !== null || this.pointerOnScrollbar) return true
    if (now() - this.lastDirectInputAt <= DIRECT_INPUT_WINDOW_MS) return false
    return nativeDelta >= dragJumpThreshold(viewportHeight, paging.nativeSize)
  }

  private resetDragIdleTimer() {
    clearTimeout(this.dragIdleTimer)
    this.dragIdleTimer = setTimeout(
      () => this.endScrollbarDrag(),
      DRAG_IDLE_MS,
    )
  }

  private endScrollbarDrag() {
    this.dragAnchor = null
    clearTimeout(this.dragIdleTimer)
    this.dragIdleTimer = undefined
  }

  private scheduleUpdate() {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      this.update()
    })
  }

  private setRange(next: GridRange): boolean {
    const current = this.range
    // Keep the objects that didn't change, so the caller can skip work for
    // them: scrolling down leaves `columns` the same object.
    const rows = sameRange(next.rows, current.rows) ? current.rows : next.rows
    const columns = sameRange(next.columns, current.columns)
      ? current.columns
      : next.columns
    if (rows === current.rows && columns === current.columns) return false

    this.range = { rows, columns }
    this.slack = {
      rows: Math.floor(Math.random() * rowStep(this.options.rows)),
      columns: Math.floor(Math.random() * COLUMN_STEP),
    }
    this.emit()
    return true
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }

  private measure(updateViewportWidth: boolean): boolean {
    const scroller = this.elements.scroller.current
    if (!scroller) return false
    this.width = scroller.clientWidth
    this.height = scroller.clientHeight
    if (!updateViewportWidth) return false
    const widthChanged = this.width !== this.viewportWidth
    this.viewportWidth = this.width
    return widthChanged
  }

  /** Keeps a detached header aligned horizontally with the scroller. */
  private syncHeaderHorizontal() {
    const scroller = this.elements.scroller.current
    const track = this.elements.headerTrack?.current
    if (!scroller || !track) {
      this.lastHeaderLeft = -1
      return
    }
    const left = scroller.scrollLeft
    if (left === this.lastHeaderLeft) return
    this.lastHeaderLeft = left
    const x = left === 0 ? 0 : -left
    track.style.transform = `translate3d(${x}px, 0, 0)`
  }

  /** Height of the area that shows rows: the scroller minus the header. */
  private bodyHeight() {
    return Math.max(this.height - this.options.headerHeight, 0)
  }

  /**
   * Built when needed, because it depends on the row count, the viewport and
   * the pixel ratio, which can all change. Building it is cheap.
   */
  private paging(): ScrollPaging {
    return createScrollPaging({
      contentSize: this.options.rows.size,
      viewportSize: this.bodyHeight(),
      limits: this.pagingLimits,
      devicePixelRatio:
        typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1,
    })
  }

  /**
   * Rows passing under a still pointer would trigger hover styles on every
   * frame. Pointer events are off on the block while scrolling, as in Pierre,
   * and come back shortly after the last scroll event.
   */
  private pausePointerEvents() {
    const block = this.elements.block.current
    if (block && !this.pointerEventsPaused) {
      block.style.pointerEvents = 'none'
      this.pointerEventsPaused = true
    }
    clearTimeout(this.pointerTimer)
    this.pointerTimer = setTimeout(
      () => this.resumePointerEvents(),
      POINTER_EVENTS_PAUSE_MS,
    )
  }

  private resumePointerEvents() {
    this.pointerEventsPaused = false
    this.elements.block.current?.style.removeProperty('pointer-events')
  }
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

const sameRange = (a: IndexRange, b: IndexRange) =>
  a.start === b.start && a.end === b.end

/** One row's height, or the average if rows vary. */
const rowStep = (rows: Axis) => (rows.count > 0 ? rows.size / rows.count : 0)

/**
 * Single-frame native `scrollTop` delta above which an unprompted scroll (no
 * recent wheel, touch or incremental key event) is treated as a scrollbar drag.
 */
const dragJumpThreshold = (viewportHeight: number, nativeSize: number) =>
  Math.max(viewportHeight * 4, Math.floor(nativeSize / 1200))

const now = () =>
  typeof performance === 'undefined' ? Date.now() : performance.now()

const isFirefox = () =>
  typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent)

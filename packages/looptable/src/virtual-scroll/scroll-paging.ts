/**
 * Scroll paging: scrolling through content taller than a browser can scroll.
 *
 * Browsers cap the size of a scroll area at tens of millions of px (Firefox
 * lower than Chrome), and positions lose precision before that cap. A table
 * of 2 million rows of 32 px is 64 million px tall.
 *
 * Past a threshold, the real ("native") scroll area is capped, and an
 * `offset` records where the native area currently sits within the full
 * ("logical") content:
 *
 *   logical scroll position = native scroll position + offset
 *
 * When the native position comes near either end of the capped area, it
 * jumps back toward the other end and the offset changes by the same amount,
 * so the logical position stays put. Rows are placed in native coordinates
 * (`toNative`), so if the caller updates them in the same frame as the jump,
 * nothing visibly moves.
 *
 *   native area, 12M px with the default limits
 *   |-- jump zone --|----------------------------------|-- jump zone --|
 *   0              1M            ^              ^     11M            12M
 *                               2M             10M
 *            landing after a jump down    landing after a jump up
 *
 * Ported from Pierre's `CodeView` (@pierre/diffs, Apache-2.0); see NOTICE.
 * `test/pierre/` holds the original code, and the tests check that this
 * version gives the same results.
 */

export interface ScrollPagingLimits {
  /**
   * Size of the native scroll area while paging is on, in px. Must stay well
   * below the browser's limit.
   */
  nativeSize: number
  /**
   * A jump happens when the native scroll position comes within this distance
   * of either end of the native area.
   */
  jumpZone: number
  /**
   * A jump lands this far from the end opposite the one it was approaching,
   * leaving room to keep scrolling the same way. Must be larger than
   * `jumpZone`, so a landing doesn't trigger another jump.
   */
  landing: number
}

export const DEFAULT_PAGING_LIMITS: ScrollPagingLimits = {
  nativeSize: 12_000_000,
  jumpZone: 1_000_000,
  landing: 2_000_000,
}

/**
 * Firefox draws some letters a pixel off once positions pass about 16.7
 * million device pixels. A smaller native area keeps positions under that,
 * even on high-density or zoomed-in screens.
 */
export const FIREFOX_PAGING_LIMITS: ScrollPagingLimits = {
  nativeSize: 2 ** 22,
  jumpZone: 500_000,
  landing: 1_000_000,
}

export interface ScrollGeometry {
  /** Full size of the content, in px. */
  contentSize: number
  /** Visible size of the scrolling area, in px. */
  viewportSize: number
  /** Default: `DEFAULT_PAGING_LIMITS`. */
  limits?: ScrollPagingLimits
  /**
   * On displays with a fractional pixel ratio (1.25, 1.5, ...), browsers store
   * scroll positions on the device-pixel grid. Native positions are rounded to
   * that grid so that `native + offset` stays exact. Default 1.
   */
  devicePixelRatio?: number
}

/** A native scroll position, together with the offset to read it with. */
export interface PagedScrollPosition {
  nativeScroll: number
  offset: number
}

export interface ScrollPaging {
  /** True when the content is too tall to scroll natively and is paged. */
  readonly enabled: boolean
  /** Size to give the native scroll area, in px. */
  readonly nativeSize: number
  /** Largest native scroll position. */
  readonly maxNativeScroll: number
  /** Largest logical scroll position. */
  readonly maxScroll: number
  /** Largest offset. 0 when paging is off. */
  readonly maxOffset: number
  /** Converts the browser's scroll position into a logical one. */
  toLogical: (nativeScroll: number, offset: number) => number
  /** Converts a logical position, such as a row's top, into a native one. */
  toNative: (logicalPosition: number, offset: number) => number
  /**
   * Where the native scroll position and the offset should be to show
   * `logicalScroll`. Keeps `offset` unless the native position would fall in a
   * jump zone or outside the native area.
   *
   * When the returned offset differs from the one passed in, set the native
   * scroll position to the returned one and re-position the rows in the same
   * frame.
   */
  resolve: (logicalScroll: number, offset: number) => PagedScrollPosition
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

export function createScrollPaging({
  contentSize,
  viewportSize,
  limits = DEFAULT_PAGING_LIMITS,
  devicePixelRatio = 1,
}: ScrollGeometry): ScrollPaging {
  const maxScroll = Math.max(contentSize - viewportSize, 0)
  // A native position past this point jumps down.
  const jumpDownAt = limits.nativeSize - limits.jumpZone
  const enabled = maxScroll > jumpDownAt
  const nativeSize = enabled
    ? Math.min(contentSize, limits.nativeSize)
    : contentSize
  const maxNativeScroll = Math.max(nativeSize - viewportSize, 0)
  const maxOffset = Math.max(maxScroll - maxNativeScroll, 0)

  const clampNative = (value: number) => clamp(value, 0, maxNativeScroll)
  const clampOffset = (value: number) => clamp(value, 0, maxOffset)
  const snap = (value: number) =>
    Math.round(value * devicePixelRatio) / devicePixelRatio

  /**
   * Shows `logicalScroll` at native position `preferredNative`, or as close to
   * it as the bounds allow. Near the start or end of the content the offset
   * can't move far enough, and the native position makes up the difference.
   */
  function jumpTo(
    logicalScroll: number,
    preferredNative: number,
  ): PagedScrollPosition {
    let nativeScroll = snap(clampNative(preferredNative))
    let offset = clampOffset(logicalScroll - nativeScroll)
    // If the offset was clamped, move the native position to make up the
    // difference. Then derive the offset again, so that rounding the native
    // position doesn't leave `native + offset` short of `logicalScroll`.
    nativeScroll = snap(clampNative(logicalScroll - offset))
    offset = clampOffset(logicalScroll - nativeScroll)
    return { nativeScroll, offset }
  }

  function resolve(
    logicalScroll: number,
    currentOffset: number,
  ): PagedScrollPosition {
    if (!enabled) {
      return { nativeScroll: clampNative(logicalScroll), offset: 0 }
    }
    const offset = clampOffset(currentOffset)
    const nativeScroll = logicalScroll - offset

    // Scrolled up into the top jump zone, with content left above: land near
    // the bottom of the native area, with room to keep scrolling up.
    if (nativeScroll < limits.jumpZone && offset > 0) {
      return jumpTo(
        logicalScroll,
        Math.min(limits.nativeSize - limits.landing, maxNativeScroll),
      )
    }
    // Scrolled down into the bottom jump zone, with content left below, or
    // asked for a position outside the native area (a programmatic scroll):
    // land near the top, with room to keep scrolling down.
    if (
      (nativeScroll > jumpDownAt && offset < maxOffset) ||
      nativeScroll < 0 ||
      nativeScroll > maxNativeScroll
    ) {
      return jumpTo(logicalScroll, limits.landing)
    }
    return { nativeScroll: snap(clampNative(nativeScroll)), offset }
  }

  return {
    enabled,
    nativeSize,
    maxNativeScroll,
    maxScroll,
    maxOffset,
    toLogical: (nativeScroll, offset) =>
      clamp(nativeScroll + clampOffset(offset), 0, maxScroll),
    toNative: (logicalPosition, offset) =>
      enabled
        ? Math.max(logicalPosition - clampOffset(offset), 0)
        : logicalPosition,
    resolve,
  }
}

/** Where a scrollbar drag started, in native and logical scroll coordinates. */
export interface DragAnchor {
  native: number
  logical: number
}

/**
 * Maps a native scrollbar position onto `[0, maxScroll]` piecewise-linearly
 * around `anchor`. Dragging down interpolates `[anchor.native, maxNative]` to
 * `[anchor.logical, maxScroll]`; dragging up interpolates `[0, anchor.native]`
 * to `[0, anchor.logical]`. This reaches both ends in a single drag without
 * rewriting `scrollTop` or jumping when a drag starts mid-table.
 */
export function mapScrollbarDrag(
  native: number,
  maxNative: number,
  maxScroll: number,
  anchor: DragAnchor,
): number {
  if (maxNative <= 0 || maxScroll <= 0) return 0
  const clampedNative = clamp(native, 0, maxNative)
  const anchorNative = clamp(anchor.native, 0, maxNative)
  const anchorLogical = clamp(anchor.logical, 0, maxScroll)

  if (clampedNative >= anchorNative) {
    const remaining = maxNative - anchorNative
    if (remaining <= 0) return maxScroll
    const t = (clampedNative - anchorNative) / remaining
    return clamp(anchorLogical + t * (maxScroll - anchorLogical), 0, maxScroll)
  }
  if (anchorNative <= 0) return 0
  const t = clampedNative / anchorNative
  return clamp(t * anchorLogical, 0, maxScroll)
}

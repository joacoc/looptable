import * as React from 'react'
import { GridVirtualizer } from '../grid-virtualizer/grid-virtualizer'
import type {
  GridRange,
  GridVirtualizerOptions,
  ScrollAlign,
} from '../grid-virtualizer/grid-virtualizer'
import { useIsomorphicLayoutEffect } from './use-isomorphic-layout-effect'

export interface GridVirtualizerHandle {
  /** The rows and columns to render. */
  range: GridRange
  /** The scroller's measured client width, in px. */
  viewportWidth: number
  scrollToRow: (index: number, align?: ScrollAlign) => void
  scrollerRef: React.RefObject<HTMLDivElement | null>
  contentRef: React.RefObject<HTMLDivElement | null>
  spacerRef: React.RefObject<HTMLDivElement | null>
  horizontalSpacerRef: React.RefObject<HTMLDivElement | null>
  blockRef: React.RefObject<HTMLDivElement | null>
  headerTrackRef: React.RefObject<HTMLDivElement | null>
}

/**
 * Connects a `GridVirtualizer` to React. Attach the returned refs to the
 * elements described in grid-virtualizer.ts and render `range`.
 *
 * The range is read with useSyncExternalStore. React renders store updates
 * synchronously, in a microtask, so the rows for a new scroll position are in
 * the DOM before the browser paints that frame, without flushSync. (A
 * useState update from a scroll handler would render a frame late.)
 *
 * Pass axes that keep their identity between renders (useMemo): a new axis
 * makes the virtualizer re-measure.
 */
export function useGridVirtualizer({
  rows,
  columns,
  headerHeight,
  overscan,
}: GridVirtualizerOptions): GridVirtualizerHandle {
  const scrollerRef = React.useRef<HTMLDivElement>(null)
  const contentRef = React.useRef<HTMLDivElement>(null)
  const spacerRef = React.useRef<HTMLDivElement>(null)
  const horizontalSpacerRef = React.useRef<HTMLDivElement>(null)
  const blockRef = React.useRef<HTMLDivElement>(null)
  const headerTrackRef = React.useRef<HTMLDivElement>(null)

  const [virtualizer] = React.useState(
    () =>
      new GridVirtualizer(
        {
          scroller: scrollerRef,
          content: contentRef,
          spacer: spacerRef,
          horizontalSpacer: horizontalSpacerRef,
          block: blockRef,
          headerTrack: headerTrackRef,
        },
        { rows, columns, headerHeight, overscan },
      ),
  )
  const range = React.useSyncExternalStore(
    virtualizer.subscribe,
    virtualizer.getRange,
    virtualizer.getRange,
  )
  const viewportWidth = React.useSyncExternalStore(
    virtualizer.subscribe,
    virtualizer.getViewportWidth,
    virtualizer.getViewportWidth,
  )
  const [, rerender] = React.useReducer((count: number) => count + 1, 0)

  useIsomorphicLayoutEffect(() => {
    virtualizer.setOptions({ rows, columns, headerHeight, overscan })
  }, [virtualizer, rows, columns, headerHeight, overscan])

  // After every range or options change, position the rows that were rendered.
  // If the range changed in the meantime, render again first; this happens on
  // mount, when the effect above computes the first range before
  // useSyncExternalStore has subscribed. A re-render requested here still
  // happens before paint.
  useIsomorphicLayoutEffect(() => {
    if (
      virtualizer.getRange() !== range ||
      virtualizer.getViewportWidth() !== viewportWidth
    ) {
      rerender()
    } else {
      virtualizer.layout()
    }
  }, [virtualizer, range, viewportWidth, rows, columns, headerHeight, overscan])

  React.useEffect(() => virtualizer.connect(), [virtualizer])

  const scrollToRow = React.useCallback(
    (index: number, align?: ScrollAlign) =>
      virtualizer.scrollToRow(index, align),
    [virtualizer],
  )

  return {
    range,
    viewportWidth,
    scrollToRow,
    scrollerRef,
    contentRef,
    spacerRef,
    horizontalSpacerRef,
    blockRef,
    headerTrackRef,
  }
}

/**
 * What the benchmark needs from each table. Rows carry `data-bench-row` and
 * cells `data-bench-column`, with their indexes, so the frame checks in
 * measure.ts work the same way for every implementation.
 */
export interface GridHandle {
  /** The scrolling element. */
  readonly scroller: HTMLElement
  /** Scrolls so that row `index` is at the top, below the header. */
  scrollToRow(index: number): void
  /**
   * Where the table is scrolled to, in px from its first row. Equals
   * `scroller.scrollTop` unless the table pages its scroll area.
   */
  logicalScrollTop(): number
}

export interface GridProps {
  rowCount: number
}

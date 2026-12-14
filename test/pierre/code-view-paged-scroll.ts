/**
 * Test oracle: Pierre's original scroll-paging code, used to check that
 * `src/core/scroll-paging.ts` gives the same results.
 *
 * Copied from @pierre/diffs, packages/diffs/src/components/CodeView.ts at
 * commit 5581c353d881715f7d651203df160cf9aebfaca4
 * (https://github.com/pierrecomputer/pierre).
 *
 * Copyright 2025 Pierre Computer Company
 * Licensed under the Apache License, Version 2.0. See LICENSE.
 *
 * Changes from the original: the `ScrollRebaseConfig` block and the methods
 * between `getMaxScrollTopForHeight` and `getPagedLayoutTop` are copied
 * unchanged, inside a small harness class. The harness supplies the members
 * they read (`getLayout`, `header`, `footer`, `getHeight`, `getScrollHeight`,
 * `scrollRebaseConfig`, `scrollPageOffset`) and a `roundToDevicePixel` that
 * reads the harness's pixel ratio instead of `window.devicePixelRatio`. The
 * public methods at the end are added so tests can call the private ones.
 */
/* eslint-disable */

let devicePixelRatio = 1;

function roundToDevicePixel(value: number): number {
  const dpr = devicePixelRatio ?? 1;
  return Math.round(value * dpr) / dpr;
}

interface PagedScrollPosition {
  pagedScrollTop: number;
  scrollPageOffset: number;
}

// Browsers cap how tall an element can be, so very large content scrolls
// inside a fixed-height container instead. When the scroll position gets
// close to either end of that container, we shift the content and jump the
// scroll position back toward the middle, so there is always room to keep
// scrolling.
interface ScrollRebaseConfig {
  // Height of the scroll container, in CSS pixels.
  containerHeight: number;
  // Scrolling up past this point jumps back down to `targetBottom`.
  triggerTop: number;
  // Where a jump lands after scrolling down past `threshold`.
  targetTop: number;
  // Where a jump lands after scrolling up past `triggerTop`.
  targetBottom: number;
  // Scrolling down past this point jumps back up to `targetTop`.
  threshold: number;
}

function createScrollRebaseConfig(
  containerHeight: number,
  triggerTop: number,
  targetTop: number
): ScrollRebaseConfig {
  return {
    containerHeight,
    triggerTop,
    targetTop,
    targetBottom: containerHeight - targetTop,
    threshold: containerHeight - triggerTop,
  };
}

const DEFAULT_SCROLL_REBASE = createScrollRebaseConfig(
  12_000_000,
  1_000_000,
  2_000_000
);

// Firefox loses precision on very large positions: past about 16.7 million
// device pixels, some letters render a pixel lower than their neighbors. A
// smaller container keeps positions under that limit, even on high-density
// or zoomed-in screens.
const FIREFOX_SCROLL_REBASE = createScrollRebaseConfig(
  2 ** 22,
  500_000,
  1_000_000
);

export { DEFAULT_SCROLL_REBASE, FIREFOX_SCROLL_REBASE, type ScrollRebaseConfig };

export class PierrePagedScroll {
  public scrollPageOffset = 0;
  private readonly header = { height: 0 };
  private readonly footer = { height: 0 };

  constructor(
    private readonly scrollHeight: number,
    private readonly height: number,
    private readonly scrollRebaseConfig: ScrollRebaseConfig,
    dpr = 1
  ) {
    devicePixelRatio = dpr;
  }

  private getLayout() {
    return { paddingTop: 0, paddingBottom: 0 };
  }

  public getHeight(): number {
    return this.height;
  }

  public getScrollHeight(): number {
    return this.scrollHeight;
  }

  // ---- Copied unchanged from CodeView ----

  private getMaxScrollTopForHeight(scrollHeight: number): number {
    const { paddingBottom, paddingTop } = this.getLayout();
    // The header/footer hosts live in `root` outside `container`, so they add to
    // the real scrollable range on top of the items + padding.
    return Math.max(
      paddingTop +
        this.header.height +
        scrollHeight +
        this.footer.height +
        paddingBottom -
        this.getHeight(),
      0
    );
  }

  private getMaxScrollTop(): number {
    return this.getMaxScrollTopForHeight(this.getScrollHeight());
  }

  private shouldRebaseScroll(): boolean {
    return this.getMaxScrollTop() > this.scrollRebaseConfig.threshold;
  }

  private getPagedScrollHeight(): number {
    return this.shouldRebaseScroll()
      ? Math.min(
          this.getScrollHeight(),
          this.scrollRebaseConfig.containerHeight
        )
      : this.getScrollHeight();
  }

  private getMaxPagedScrollTop(): number {
    return this.getMaxScrollTopForHeight(this.getPagedScrollHeight());
  }

  private clampPagedScrollTop(value: number): number {
    const maxScroll = this.getMaxPagedScrollTop();
    return Math.max(0, Math.min(value, maxScroll));
  }

  /**
   * Clamps a logical scroll position to the min/max allowable scroll range
   * based on the full computed content height.
   */
  private clampScrollTop(value: number): number {
    const maxScroll = this.getMaxScrollTop();
    return Math.max(0, Math.min(value, maxScroll));
  }

  private getMaxScrollPageOffset(): number {
    return Math.max(this.getMaxScrollTop() - this.getMaxPagedScrollTop(), 0);
  }

  private clampScrollPageOffset(value: number): number {
    const maxOffset = this.getMaxScrollPageOffset();
    return Math.max(0, Math.min(value, maxOffset));
  }

  private resolveScrollPageWindow(
    scrollTop: number,
    preferredPagedScrollTop: number
  ): { pagedScrollTop: number; scrollPageOffset: number } {
    let pagedScrollTop = roundToDevicePixel(
      this.clampPagedScrollTop(preferredPagedScrollTop)
    );
    let scrollPageOffset = this.clampScrollPageOffset(
      scrollTop - pagedScrollTop
    );

    pagedScrollTop = roundToDevicePixel(
      this.clampPagedScrollTop(scrollTop - scrollPageOffset)
    );
    scrollPageOffset = this.clampScrollPageOffset(scrollTop - pagedScrollTop);
    return { pagedScrollTop, scrollPageOffset };
  }

  /**
   * Resolve how a logical scrollTop maps onto the reusable paged scroll window
   * without mutating the current page offset.
   */
  private resolvePagedScrollPosition(
    logicalScrollTop: number
  ): PagedScrollPosition {
    if (!this.shouldRebaseScroll()) {
      return {
        pagedScrollTop: this.clampPagedScrollTop(logicalScrollTop),
        scrollPageOffset: 0,
      };
    }

    const { scrollPageOffset, scrollRebaseConfig } = this;
    const currentPageOffset = this.clampScrollPageOffset(scrollPageOffset);

    const pagedScrollTop = logicalScrollTop - currentPageOffset;
    const pagedMaxScrollTop = this.getMaxPagedScrollTop();
    const maxRebaseOffset = this.getMaxScrollPageOffset();
    const shouldMoveDown =
      pagedScrollTop > scrollRebaseConfig.threshold &&
      currentPageOffset < maxRebaseOffset;
    const shouldMoveUp =
      pagedScrollTop < scrollRebaseConfig.triggerTop && currentPageOffset > 0;

    if (
      pagedScrollTop < 0 ||
      pagedScrollTop > pagedMaxScrollTop ||
      shouldMoveDown ||
      shouldMoveUp
    ) {
      const nextWindow = this.resolveScrollPageWindow(
        logicalScrollTop,
        shouldMoveUp
          ? Math.min(scrollRebaseConfig.targetBottom, pagedMaxScrollTop)
          : scrollRebaseConfig.targetTop
      );
      return nextWindow;
    }

    return {
      pagedScrollTop: roundToDevicePixel(
        this.clampPagedScrollTop(pagedScrollTop)
      ),
      scrollPageOffset: currentPageOffset,
    };
  }

  private needsScrollPageUpdate(logicalScrollTop: number): boolean {
    const roundedScrollTop = roundToDevicePixel(
      this.clampScrollTop(logicalScrollTop)
    );
    const { scrollPageOffset } =
      this.resolvePagedScrollPosition(roundedScrollTop);
    return scrollPageOffset !== this.scrollPageOffset;
  }

  private getPagedLayoutTop(logicalTop: number): number {
    if (!this.shouldRebaseScroll()) {
      return logicalTop;
    }
    return Math.max(logicalTop - this.scrollPageOffset, 0);
  }

  // ---- Harness ----

  public shouldRebase(): boolean {
    return this.shouldRebaseScroll();
  }
  public pagedScrollHeight(): number {
    return this.getPagedScrollHeight();
  }
  public maxPageOffset(): number {
    return this.getMaxScrollPageOffset();
  }
  public resolve(logicalScrollTop: number): PagedScrollPosition {
    return this.resolvePagedScrollPosition(logicalScrollTop);
  }
  public layoutTop(logicalTop: number): number {
    return this.getPagedLayoutTop(logicalTop);
  }
  /** As in CodeView's `getScrollTop`: native scrollTop to logical. */
  public logicalScrollTop(nativeScrollTop: number): number {
    return this.clampScrollTop(nativeScrollTop + this.scrollPageOffset);
  }
}

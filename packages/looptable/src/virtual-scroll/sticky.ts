/**
 * The rendered rows sit in one block with `position: sticky` and the same
 * negative inset on both edges, `top: X; bottom: X`, where
 *
 *   X = scrollportSize - blockSize
 *
 * A sticky element stays at least its inset away from the scrollport's edges.
 * With this negative X that means:
 *
 *   - `top: X`: the block's bottom edge can't rise above the scrollport's
 *     bottom edge.
 *   - `bottom: X`: the block's top edge can't sink below the scrollport's top
 *     edge.
 *
 * While the scrollport is inside the block, neither limit applies, so the block
 * scrolls natively at the browser's speed. If a fast scroll outruns JavaScript
 * and reaches the end of the rendered rows, the block pins to that edge instead
 * of scrolling away. The viewport keeps showing the last rendered rows, never
 * blank space, until the rows for the new position are rendered a frame later.
 *
 * Example: a 600 px scrollport and a 1,000 px block give `top: -400px;
 * bottom: -400px`. The block can scroll up to 400 px in either direction before
 * it pins.
 *
 * When something else, such as a sticky table header, covers the top of the
 * scrollport, the block has to cover only the area below it. Then `bottom`
 * comes from that area's size instead, so the block's top edge can't sink
 * below the header: a 36 px header over the 600 px scrollport above gives
 * `top: -400px; bottom: -436px`. With the same value on both edges, the block
 * would pin 36 px early at the bottom and be pushed up whenever less than
 * 36 px of rows were rendered above the viewport.
 *
 * This is the technique from Pierre's `CodeView` (@pierre/diffs, Apache-2.0).
 * See NOTICE.
 */

/**
 * The value to use for both `top` and `bottom` (or `left` and `right`) of the
 * sticky block, in px.
 *
 * `slack`, from 0 up to one row, makes the inset that much smaller. The block
 * then pins up to `slack` px short of the exact edge, still covering the
 * scrollport. Pierre picks a random slack for each render so that, while the
 * scrollbar is dragged fast, the pinned rows don't line up exactly with the
 * previous frame and read as moving rather than stuck.
 *
 * Returns 0 when the block is not taller than the scrollport (by more than
 * `slack`). That only happens when there is too little content to fill the
 * scrollport, so there is nothing to pin.
 */
export function stickyInset(
  scrollportSize: number,
  blockSize: number,
  slack = 0,
): number {
  return Math.min(scrollportSize - Math.max(blockSize - slack, 0), 0)
}

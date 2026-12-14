import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { LooptableGrid } from './looptable-grid'
import { FrameClock, startJank } from './frames'
import type { GridHandle } from './grid'
import { checkFrame, lastVisibleRow } from './measure'
import type { BenchApi, Implementation } from './protocol'
import { runScenario, scrollToStart, settle } from './scenarios'
import { TanStackGrid } from './tanstack-grid'
import type { TanStackRecord } from './tanstack-grid'

/**
 * The benchmark page: `?impl=looptable|tanstack&rows=N`. Nothing renders until
 * the runner calls `window.bench.mount()`.
 */

const params = new URLSearchParams(location.search)
const impl = (params.get('impl') ?? 'looptable') as Implementation
const rowCount = Number(params.get('rows') ?? 1_000_000)

const gridRef = React.createRef<GridHandle>()
const clock = new FrameClock(() => checkFrame(gridRef.current))
const root = createRoot(document.getElementById('root')!)
let stopJank = () => {}
let data: TanStackRecord[] = []

function context() {
  const grid = gridRef.current
  if (!grid) throw new Error('Call mount() first.')
  return { clock, grid, rowCount }
}

const bench: BenchApi = {
  async refreshInterval() {
    const intervals: number[] = []
    await clock.afterPaint()
    for (let i = 0; i < 40; i++)
      intervals.push((await clock.nextFrame()).interval)
    intervals.sort((a, b) => a - b)
    return intervals[intervals.length >> 1]
  },

  async prepare() {
    if (impl === 'tanstack') {
      data = Array.from({ length: rowCount }, (_, index) => ({ index }))
    }
    await clock.afterPaint()
  },

  async mount() {
    await clock.afterPaint()

    const start = performance.now()
    root.render(
      impl === 'tanstack' ? (
        <TanStackGrid ref={gridRef} data={data} />
      ) : (
        <LooptableGrid ref={gridRef} rowCount={rowCount} />
      ),
    )
    for (;;) {
      const frame = await clock.nextFrame()
      if (gridRef.current && frame.blank < 0.002) break
    }
    const ms = performance.now() - start
    await settle(clock)
    return { ms }
  },

  async reach() {
    const { grid } = context()
    grid.scrollToRow(rowCount - 1)
    await settle(clock)
    return { lastVisibleRow: lastVisibleRow(grid) }
  },

  run: (scenario) => runScenario(scenario, context()),

  async startRecording({ jank }) {
    await scrollToStart(context(), 0)
    clock.startRecording()
    if (jank) stopJank = startJank(150, 60)
  },

  async stopRecording() {
    stopJank()
    stopJank = () => {}
    await settle(clock, 3)
    return { frames: clock.stopRecording() }
  },
}

window.bench = bench

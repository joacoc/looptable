/**
 * Runs the benchmark in real browsers and prints a comparison.
 *
 *   pnpm bench
 *   pnpm bench --browsers chromium --rows 1000000 --runs 3
 *
 * Options, comma-separated where plural:
 *   --browsers  chromium,firefox,webkit (default: all)
 *   --impls     looptable,tanstack (default: both)
 *   --rows      row counts (default: 10000,1000000,10000000)
 *   --runs      runs of each case; the report shows medians (default: 1)
 *   --report    print the report for bench/results/latest.json, without
 *               running anything
 *
 * Writes bench/results/latest.json and bench/results/latest.txt.
 * See bench/README.md for what each number means.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { chromium, firefox, webkit } from 'playwright'
import type { Browser, CDPSession, Page } from 'playwright'
import { build, preview } from 'vite'
import type { DrivenScenario, Implementation, Recording } from './src/protocol'

const BENCH_DIR = import.meta.dirname
const VIEWPORT = { width: 1280, height: 800 }
/** As in src/data.ts. */
const HEADER_HEIGHT = 36
/** A frame with more of the viewport than this blank counts as blank. */
const BLANK_THRESHOLD = 0.002
/** A frame with rows further than this from where they belong is stale. */
const STALE_THRESHOLD = 1
const MOUNT_TIMEOUT = 120_000
const SCENARIO_TIMEOUT = 60_000
const WHEEL_EVENTS = 60
const WHEEL_DELTA = 200
/** A fast trackpad fling: px, and px per second. */
const GESTURE_DISTANCE = 12_000
const GESTURE_SPEED = 6_000
const DRIVEN: DrivenScenario[] = ['fling', 'drag', 'horizontal', 'jump']
const BROWSERS = { chromium, firefox, webkit }
type BrowserName = keyof typeof BROWSERS

interface ScenarioSummary {
  frames: number
  workP50: number
  workP95: number
  workMax: number
  /** Frames the display could have shown but didn't get. */
  dropped: number
  blankFrames: number
  maxBlank: number
  staleFrames: number
  maxStale: number
  jumps?: number
  missedJumps?: number
  /** Mean, for the jumps that reached their target. */
  framesToTarget?: number
  /**
   * Recorded while tracing, which slows the browser down: report what was
   * drawn, not timings.
   */
  traced?: boolean
  /** Chromium only: frames as painted, from trace screenshots. */
  paintedFrames?: number
  paintedBlankFrames?: number
  paintedMaxBlank?: number
}

interface RunResult {
  browser: BrowserName
  impl: Implementation
  rows: number
  error?: string
  mountMs?: number
  /** Chromium only. JS heap after mounting, less the heap before, with the data. */
  heapMB?: number
  lastVisibleRow?: number
  scenarios: Record<string, ScenarioSummary>
}

const { values: options } = parseArgs({
  options: {
    browsers: { type: 'string', default: 'chromium,firefox,webkit' },
    impls: { type: 'string', default: 'looptable,tanstack' },
    rows: { type: 'string', default: '10000,1000000,10000000' },
    runs: { type: 'string', default: '1' },
    report: { type: 'boolean', default: false },
  },
})
const browsers = list(options.browsers) as BrowserName[]
const impls = list(options.impls) as Implementation[]
const rowCounts = list(options.rows).map(Number)
const runs = Number(options.runs)
for (const name of browsers) {
  if (!(name in BROWSERS)) throw new Error(`Unknown browser: ${name}`)
}

const resultsDir = path.join(BENCH_DIR, 'results')
if (options.report) {
  const saved = JSON.parse(
    await readFile(path.join(resultsDir, 'latest.json'), 'utf8'),
  ) as { results: RunResult[] }
  console.log(formatReport(saved.results))
} else {
  const results = await runAll()
  const report = formatReport(results)
  console.log(`\n${report}`)
  await mkdir(resultsDir, { recursive: true })
  await writeFile(
    path.join(resultsDir, 'latest.json'),
    JSON.stringify({ date: new Date().toISOString(), results }, null, 2),
  )
  await writeFile(path.join(resultsDir, 'latest.txt'), report)
}

async function runAll(): Promise<RunResult[]> {
  const configFile = path.join(BENCH_DIR, 'vite.config.ts')
  await build({ configFile })
  const server = await preview({ configFile, preview: { port: 0 } })
  const url = server.resolvedUrls!.local[0]
  const results: RunResult[] = []
  try {
    for (const browser of browsers) {
      for (const rows of rowCounts) {
        for (const impl of impls) {
          const attempts: RunResult[] = []
          for (let run = 0; run < runs; run++) {
            const label = `${browser} ${impl} ${formatCount(rows)} rows${runs > 1 ? ` (run ${run + 1})` : ''}`
            process.stdout.write(`${label}… `)
            const started = performance.now()
            const result = await runCase(url, browser, impl, rows)
            attempts.push(result)
            const seconds = ((performance.now() - started) / 1000).toFixed(0)
            console.log(
              result.error ? `failed: ${result.error}` : `${seconds} s`,
            )
          }
          results.push(median(attempts))
        }
      }
    }
  } finally {
    await server.close()
  }
  return results
}

/** Runs every scenario for one implementation and size, in a new browser. */
async function runCase(
  url: string,
  name: BrowserName,
  impl: Implementation,
  rows: number,
): Promise<RunResult> {
  const result: RunResult = { browser: name, impl, rows, scenarios: {} }
  // New headless Chromium is the full browser, with the same compositor.
  const browser = await BROWSERS[name].launch(
    name === 'chromium' ? { channel: 'chromium' } : {},
  )
  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
    })
    const page = await context.newPage()
    await page.goto(`${url}?impl=${impl}&rows=${rows}`)
    await page.waitForFunction(() => 'bench' in window)
    const cdp = name === 'chromium' ? await context.newCDPSession(page) : null

    const refresh = await page.evaluate(() => window.bench.refreshInterval())
    await page.evaluate(() => window.bench.prepare())
    const heapBefore = cdp ? await heapMB(cdp) : 0
    const mount = await withTimeout(
      page.evaluate(() => window.bench.mount()),
      MOUNT_TIMEOUT,
      'mounting',
    )
    result.mountMs = mount.ms
    if (cdp) result.heapMB = (await heapMB(cdp)) - heapBefore

    const reach = await page.evaluate(() => window.bench.reach())
    result.lastVisibleRow = reach.lastVisibleRow

    for (const scenario of DRIVEN) {
      const recording = await withTimeout(
        page.evaluate((scenario) => window.bench.run(scenario), scenario),
        SCENARIO_TIMEOUT,
        scenario,
      )
      result.scenarios[scenario] = summarize(recording, refresh)
    }
    result.scenarios.wheel = await withTimeout(
      wheel(page, refresh),
      SCENARIO_TIMEOUT,
      'wheel',
    )
    if (cdp) {
      for (const jank of [false, true]) {
        result.scenarios[jank ? 'gesture + jank' : 'gesture'] =
          await withTimeout(
            gesture(page, browser, cdp, jank, refresh),
            SCENARIO_TIMEOUT,
            'gesture',
          )
      }
    }
  } catch (error) {
    result.error =
      error instanceof Error ? error.message.split('\n')[0] : String(error)
  } finally {
    await browser.close()
  }
  return result
}

/**
 * Scrolls with wheel events, one about every frame. Headless browsers handle
 * these on the main thread, so they can't show what happens when the
 * compositor scrolls ahead of JavaScript; `gesture` does.
 */
async function wheel(page: Page, refresh: number): Promise<ScenarioSummary> {
  await page.evaluate(() => window.bench.startRecording({ jank: false }))
  await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2)
  for (let i = 0; i < WHEEL_EVENTS; i++) {
    await page.mouse.wheel(0, WHEEL_DELTA)
    await page.waitForTimeout(16)
  }
  await page.waitForTimeout(300)
  return summarize(
    await page.evaluate(() => window.bench.stopRecording()),
    refresh,
  )
}

/**
 * Chromium only. Scrolls with a gesture Chromium synthesizes like real
 * trackpad input, which its compositor thread scrolls without waiting for
 * JavaScript. With `jank`, the main thread is blocked for 60 ms every 150 ms,
 * so the compositor gets ahead of the table's rendering. What the page sees
 * just before its own paints can't show that; trace screenshots of every
 * frame the compositor drew can.
 */
async function gesture(
  page: Page,
  browser: Browser,
  cdp: CDPSession,
  jank: boolean,
  refresh: number,
): Promise<ScenarioSummary> {
  await page.evaluate((jank) => window.bench.startRecording({ jank }), jank)
  await browser.startTracing(page, {
    screenshots: true,
    categories: ['disabled-by-default-devtools.screenshot'],
  })
  await cdp.send('Input.synthesizeScrollGesture', {
    x: VIEWPORT.width / 2,
    y: VIEWPORT.height / 2,
    yDistance: -GESTURE_DISTANCE,
    speed: GESTURE_SPEED,
    gestureSourceType: 'mouse',
  })
  await page.waitForTimeout(200)
  const trace = await browser.stopTracing()
  const summary = summarize(
    await page.evaluate(() => window.bench.stopRecording()),
    refresh,
  )
  const painted = await blankInScreenshots(page, trace)
  summary.traced = true
  summary.paintedFrames = painted.length
  summary.paintedBlankFrames = painted.filter(
    (blank) => blank > BLANK_THRESHOLD,
  ).length
  summary.paintedMaxBlank = Math.max(0, ...painted)
  return summary
}

/**
 * The fraction of each screenshot below the header that is magenta, the
 * scroller's background: area where no row was painted.
 */
async function blankInScreenshots(page: Page, trace: Buffer) {
  const parsed = JSON.parse(trace.toString('utf8'))
  const events: Array<{ name: string; args?: { snapshot?: string } }> =
    Array.isArray(parsed) ? parsed : parsed.traceEvents
  const snapshots = events
    .filter((event) => event.name === 'Screenshot' && event.args?.snapshot)
    .map((event) => event.args!.snapshot!)

  const analysis = await page.context().newPage()
  try {
    return await analysis.evaluate(
      async ({ snapshots, headerFraction }) => {
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d', { willReadFrequently: true })!
        const blank: number[] = []
        for (const snapshot of snapshots) {
          const image = new Image()
          image.src = `data:image/jpeg;base64,${snapshot}`
          await image.decode()
          canvas.width = image.width
          canvas.height = image.height
          context.drawImage(image, 0, 0)
          const top = Math.ceil(image.height * headerFraction)
          const { data } = context.getImageData(
            0,
            top,
            image.width,
            image.height - top,
          )
          let magenta = 0
          for (let i = 0; i < data.length; i += 4) {
            if (data[i] > 180 && data[i + 1] < 100 && data[i + 2] > 180) {
              magenta++
            }
          }
          blank.push(magenta / (data.length / 4))
        }
        return blank
      },
      { snapshots, headerFraction: HEADER_HEIGHT / VIEWPORT.height },
    )
  } finally {
    await analysis.close()
  }
}

function summarize(recording: Recording, refresh: number): ScenarioSummary {
  const { frames, jumps } = recording
  const work = frames.map((frame) => frame.work).sort((a, b) => a - b)
  const summary: ScenarioSummary = {
    frames: frames.length,
    workP50: percentile(work, 0.5),
    workP95: percentile(work, 0.95),
    workMax: work[work.length - 1] ?? 0,
    // The first frame's interval reaches back to before the recording.
    dropped: frames
      .slice(1)
      .reduce(
        (sum, frame) =>
          sum + Math.max(Math.round(frame.interval / refresh) - 1, 0),
        0,
      ),
    blankFrames: frames.filter((frame) => frame.blank > BLANK_THRESHOLD).length,
    maxBlank: Math.max(0, ...frames.map((frame) => frame.blank)),
    staleFrames: frames.filter((frame) => frame.stale > STALE_THRESHOLD).length,
    maxStale: Math.max(0, ...frames.map((frame) => frame.stale)),
  }
  if (jumps) {
    const reached = jumps.filter((frames) => frames !== null)
    summary.jumps = jumps.length
    summary.missedJumps = jumps.length - reached.length
    summary.framesToTarget = reached.length
      ? reached.reduce((sum, frames) => sum + frames, 0) / reached.length
      : 0
  }
  return summary
}

/** Combines runs of one case: the median of every number. */
function median(attempts: RunResult[]): RunResult {
  const failed = attempts.find((attempt) => attempt.error)
  if (failed || attempts.length === 1) return failed ?? attempts[0]
  const pick = (values: Array<number | undefined>) => {
    const defined = values.filter((value) => value !== undefined)
    return defined.length
      ? percentile(
          defined.sort((a, b) => a - b),
          0.5,
        )
      : undefined
  }
  const scenarios: Record<string, ScenarioSummary> = {}
  for (const name of Object.keys(attempts[0].scenarios)) {
    const runs = attempts.map((attempt) => attempt.scenarios[name])
    const keys = Object.keys(runs[0]) as Array<keyof ScenarioSummary>
    scenarios[name] = Object.fromEntries(
      keys.map((key) => {
        const values = runs.map((run) => run[key])
        // Flags such as `traced` are the same in every run.
        return [
          key,
          typeof values[0] === 'number' ? pick(values as number[]) : values[0],
        ]
      }),
    ) as unknown as ScenarioSummary
  }
  return {
    ...attempts[0],
    mountMs: pick(attempts.map((attempt) => attempt.mountMs)),
    heapMB: pick(attempts.map((attempt) => attempt.heapMB)),
    lastVisibleRow: Math.min(
      ...attempts.map((attempt) => attempt.lastVisibleRow ?? -1),
    ),
    scenarios,
  }
}

function formatReport(results: RunResult[]): string {
  const unique = <T>(values: T[]) => [...new Set(values)]
  const impls = unique(results.map((result) => result.impl))
  const sections: string[] = []
  for (const browser of unique(results.map((result) => result.browser))) {
    for (const rows of unique(results.map((result) => result.rows))) {
      const cases = impls.map((impl) =>
        results.find(
          (result) =>
            result.browser === browser &&
            result.impl === impl &&
            result.rows === rows,
        ),
      )
      const lines: string[][] = [
        [`${browser}, ${formatCount(rows)} rows`, '', ...impls],
      ]
      const add = (
        group: string,
        metric: string,
        format: (result: RunResult) => string | undefined,
      ) => {
        const cells = cases.map((result) =>
          !result ? '' : result.error ? '' : (format(result) ?? ''),
        )
        if (cells.some(Boolean)) lines.push([group, metric, ...cells])
      }

      if (cases.some((result) => result?.error)) {
        lines.push([
          '',
          'failed',
          ...cases.map((result) => result?.error ?? ''),
        ])
      }
      add('mount', '', (r) => ms(r.mountMs))
      add('JS heap', 'after mount', (r) =>
        r.heapMB === undefined ? undefined : `${r.heapMB.toFixed(1)} MB`,
      )
      add('last row', 'reachable', (r) =>
        r.lastVisibleRow === rows - 1
          ? 'yes'
          : `no, stops at ${formatCount(r.lastVisibleRow ?? 0)}`,
      )
      const names = Object.keys(
        cases.find((result) => result && !result.error)?.scenarios ?? {},
      )
      for (const name of names) {
        const scenario = (r: RunResult) => r.scenarios[name]
        const traced = cases.some((r) => r?.scenarios[name]?.traced)
        // The scenario's name goes on its first line.
        let group = name
        const addLine = (
          metric: string,
          format: (s: ScenarioSummary) => string | undefined,
        ) => {
          const before = lines.length
          add(group, metric, (r) =>
            scenario(r) ? format(scenario(r)) : undefined,
          )
          if (lines.length > before) group = ''
        }
        if (!traced) {
          addLine(
            'work p50 / p95 / max',
            (s) =>
              `${s.workP50.toFixed(1)} / ${s.workP95.toFixed(1)} / ${s.workMax.toFixed(1)} ms`,
          )
          addLine('dropped frames', (s) => `${s.dropped}`)
          addLine(
            'blank / stale frames',
            (s) => `${s.blankFrames} / ${s.staleFrames} of ${s.frames}`,
          )
        }
        addLine('missed jumps', (s) =>
          s.missedJumps === undefined
            ? undefined
            : `${s.missedJumps} of ${s.jumps}` +
              (s.missedJumps < s.jumps!
                ? `, the rest in ${s.framesToTarget!.toFixed(1)} frames`
                : ''),
        )
        addLine('painted blank frames', (s) =>
          s.paintedFrames === undefined
            ? undefined
            : `${s.paintedBlankFrames} of ${s.paintedFrames}, max ${percent(s.paintedMaxBlank!)}`,
        )
      }
      sections.push(formatColumns(lines))
    }
  }
  return sections.join('\n\n') + '\n'
}

function formatColumns(lines: string[][]): string {
  const widths = lines[0].map((_, column) =>
    Math.max(...lines.map((line) => (line[column] ?? '').length)),
  )
  return lines
    .map((line) =>
      line
        .map((cell, column) => cell.padEnd(widths[column]))
        .join('  ')
        .trimEnd(),
    )
    .join('\n')
}

async function heapMB(cdp: CDPSession): Promise<number> {
  await cdp.send('HeapProfiler.collectGarbage')
  const { usedSize } = await cdp.send('Runtime.getHeapUsage')
  return usedSize / 2 ** 20
}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${what} took over ${ms / 1000} s`)),
      ms,
    )
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  return sorted[Math.min(Math.floor(sorted.length * p), sorted.length - 1)]
}

function list(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function formatCount(count: number) {
  return count.toLocaleString('en-US')
}

function ms(value: number | undefined) {
  return value === undefined
    ? undefined
    : `${formatCount(Math.round(value))} ms`
}

function percent(fraction: number) {
  return `${(fraction * 100).toFixed(1)}%`
}

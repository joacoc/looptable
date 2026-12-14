// @vitest-environment node
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import type { ViteDevServer } from 'vite'
import { chromium } from 'playwright'
import type { Browser, Locator, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SNAPSHOT_DIR = path.join(__dirname, '__snapshots__')
const UPDATE_SNAPSHOTS =
  process.env.UPDATE_SNAPSHOTS === '1' ||
  process.argv.includes('-u') ||
  process.argv.includes('--update')

/** Max per-channel (RGBA) delta tolerated as anti-aliasing noise. */
const CHANNEL_THRESHOLD = 2
/** Max fraction of differing pixels before failing the visual snapshot. */
const MAX_DIFF_RATIO = 0.001

interface DiffResult {
  width: number
  height: number
  expectedWidth: number
  expectedHeight: number
  diffPixels: number
  totalPixels: number
}

async function diffPngs(
  page: Page,
  actual: Buffer,
  expected: Buffer,
): Promise<DiffResult> {
  const actualBase64 = actual.toString('base64')
  const expectedBase64 = expected.toString('base64')
  return page.evaluate(
    async ({ a, b, threshold }) => {
      const load = (base64: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image()
          img.onload = () => resolve(img)
          img.onerror = reject
          img.src = `data:image/png;base64,${base64}`
        })
      const [imgA, imgB] = await Promise.all([load(a), load(b)])
      if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
        return {
          width: imgA.width,
          height: imgA.height,
          expectedWidth: imgB.width,
          expectedHeight: imgB.height,
          diffPixels: imgA.width * imgA.height,
          totalPixels: Math.max(
            imgA.width * imgA.height,
            imgB.width * imgB.height,
          ),
        }
      }
      const canvas = document.createElement('canvas')
      canvas.width = imgA.width
      canvas.height = imgA.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(imgA, 0, 0)
      const dataA = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(imgB, 0, 0)
      const dataB = ctx.getImageData(0, 0, canvas.width, canvas.height).data

      let diffPixels = 0
      const totalPixels = canvas.width * canvas.height
      for (let i = 0; i < dataA.length; i += 4) {
        if (
          Math.abs(dataA[i] - dataB[i]) > threshold ||
          Math.abs(dataA[i + 1] - dataB[i + 1]) > threshold ||
          Math.abs(dataA[i + 2] - dataB[i + 2]) > threshold ||
          Math.abs(dataA[i + 3] - dataB[i + 3]) > threshold
        ) {
          diffPixels++
        }
      }
      return {
        width: imgA.width,
        height: imgA.height,
        expectedWidth: imgB.width,
        expectedHeight: imgB.height,
        diffPixels,
        totalPixels,
      }
    },
    { a: actualBase64, b: expectedBase64, threshold: CHANNEL_THRESHOLD },
  )
}

async function expectScreenshotMatch(
  page: Page,
  locator: Locator,
  name: string,
) {
  await locator.scrollIntoViewIfNeeded()
  await locator.locator('.lt-body .lt-row').first().waitFor({ state: 'visible' })
  // Wait two frames so layout and sticky positioning settle before capture.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )

  const actual = await locator.screenshot({ animations: 'disabled' })
  const snapshotPath = path.join(SNAPSHOT_DIR, `${name}.png`)
  const actualPath = path.join(SNAPSHOT_DIR, `${name}.actual.png`)

  if (UPDATE_SNAPSHOTS || !fs.existsSync(snapshotPath)) {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true })
    fs.writeFileSync(snapshotPath, actual)
    if (fs.existsSync(actualPath)) fs.unlinkSync(actualPath)
    return
  }

  const expected = fs.readFileSync(snapshotPath)
  if (actual.equals(expected)) {
    if (fs.existsSync(actualPath)) fs.unlinkSync(actualPath)
    return
  }

  const diff = await diffPngs(page, actual, expected)
  const ratio = diff.totalPixels > 0 ? diff.diffPixels / diff.totalPixels : 0

  if (
    diff.width !== diff.expectedWidth ||
    diff.height !== diff.expectedHeight ||
    ratio > MAX_DIFF_RATIO
  ) {
    fs.writeFileSync(actualPath, actual)
    throw new Error(
      `Visual snapshot mismatch for "${name}": ` +
        `actual ${diff.width}x${diff.height} vs expected ${diff.expectedWidth}x${diff.expectedHeight}, ` +
        `${diff.diffPixels}/${diff.totalPixels} pixels differ (${(ratio * 100).toFixed(3)}%). ` +
        `Saved actual screenshot to ${path.relative(process.cwd(), actualPath)}. ` +
        `Run \`UPDATE_SNAPSHOTS=1 pnpm test\` to update snapshots.`,
    )
  }

  if (fs.existsSync(actualPath)) fs.unlinkSync(actualPath)
}

describe('showcase visual snapshots', () => {
  let server: ViteDevServer
  let browser: Browser
  let page: Page

  beforeAll(async () => {
    server = await createServer({
      root: path.resolve(__dirname, '../../../../apps/showcase'),
      server: { port: 0 },
      logLevel: 'silent',
    })
    await server.listen()
    const address = server.httpServer?.address()
    if (!address || typeof address === 'string') {
      throw new Error('Failed to start showcase Vite server')
    }

    browser = await chromium.launch()
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
    })
    page = await context.newPage()

    // Keep tests offline-safe and deterministic by aborting external font hosts.
    await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) =>
      route.abort(),
    )

    await page.goto(`http://localhost:${address.port}`, {
      waitUntil: 'networkidle',
    })
    await page.evaluate(() => document.fonts.ready)
  }, 30_000)

  afterAll(async () => {
    await browser?.close()
    await server?.close()
  })

  it('matches the Transactions table snapshot', async () => {
    const card = page
      .locator('section[aria-label="Transactions table"] > div.rounded-xl')
      .first()
    await expectScreenshotMatch(page, card, 'transactions')
    expect(
      fs.existsSync(path.join(SNAPSHOT_DIR, 'transactions.png')),
    ).toBe(true)
  }, 15_000)

  it('matches the Auto Size columns table snapshot', async () => {
    const card = page
      .locator('section', { hasText: 'Auto Size columns' })
      .locator('div.rounded-xl')
      .first()
    await expectScreenshotMatch(page, card, 'auto-size-columns')
    expect(
      fs.existsSync(path.join(SNAPSHOT_DIR, 'auto-size-columns.png')),
    ).toBe(true)
  }, 15_000)

  it('matches the Custom styling table snapshot', async () => {
    const card = page
      .locator('section', { hasText: 'Custom styling' })
      .locator('div.rounded-xl')
      .first()
    await expectScreenshotMatch(page, card, 'custom-styling')
    expect(
      fs.existsSync(path.join(SNAPSHOT_DIR, 'custom-styling.png')),
    ).toBe(true)
  }, 15_000)
})

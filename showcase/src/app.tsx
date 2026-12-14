import * as React from 'react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../src'
import {
  INITIAL_RELEASES,
  TRANSACTION_COLUMNS,
  getTelemetryRow,
  getTransactionRow,
} from './data'
import type { EventStatus } from './data'
import { CopyPromptButton } from './prompt'
import { GithubButton } from './github'

type SortKey =
  'package' | 'version' | 'channel' | 'sizeKb' | 'downloads' | 'released'

const ROW_COUNT = 1_000_000

const DENSITIES = [
  { label: 'Compact', height: 32 },
  { label: 'Default', height: 40 },
  { label: 'Airy', height: 48 },
] as const

const STATS = [
  { value: '~30ms', label: 'Mount on 10M rows' },
  { value: '5.7kB', label: 'Gzipped size' },
  { value: '0', label: 'Dependencies' },
  { value: '1.1MB', label: 'JS heap on 10M rows' },
] as const

const LIGHT_PILL_TONES: Record<EventStatus, { pill: string; dot: string }> = {
  ok: {
    pill: 'bg-green-50 text-green-700',
    dot: 'bg-green-500',
  },
  slow: {
    pill: 'bg-amber-50 text-amber-700',
    dot: 'bg-amber-500',
  },
  warn: {
    pill: 'bg-orange-50 text-orange-700',
    dot: 'bg-orange-500',
  },
  error: {
    pill: 'bg-red-50 text-red-700',
    dot: 'bg-red-500',
  },
}

const segBtnClass = (active: boolean) =>
  `cursor-pointer rounded-sm px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
    active
      ? 'bg-white text-gray-900 shadow-xs ring-1 ring-gray-200'
      : 'text-gray-500 hover:text-gray-900'
  }`

const sortBtnClass =
  'inline-flex cursor-pointer items-center gap-1.5 text-inherit hover:text-gray-600'

const numberFormat = new Intl.NumberFormat('en-US')

const INSTALL_COMMAND = 'pnpm add looptable'

function CopyInstallCommand() {
  const [status, setStatus] = React.useState<'idle' | 'copied' | 'error'>(
    'idle',
  )

  React.useEffect(() => {
    if (status === 'idle') return
    const timeout = window.setTimeout(() => setStatus('idle'), 2500)
    return () => window.clearTimeout(timeout)
  }, [status])

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(INSTALL_COMMAND)
      setStatus('copied')
    } catch {
      setStatus('error')
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={copyCommand}
        aria-label="Copy install command"
        className="mt-1 inline-grid cursor-pointer place-items-center rounded-b-lg bg-zinc-200/75 px-3 py-1 font-mono text-sm text-gray-700 opacity-90 transition-colors hover:bg-zinc-200/80 hover:text-gray-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900"
      >
        <code
          aria-hidden="true"
          className="invisible col-start-1 row-start-1 select-none"
        >
          {INSTALL_COMMAND}
        </code>
        <code className="col-start-1 row-start-1">
          {status === 'copied'
            ? 'Copied!'
            : status === 'error'
              ? 'Try again'
              : INSTALL_COMMAND}
        </code>
      </button>
      <span role="status" className="sr-only">
        {status === 'copied'
          ? 'Install command copied to clipboard.'
          : status === 'error'
            ? 'Could not copy the install command. Please try again.'
            : ''}
      </span>
    </>
  )
}

function HeroGridBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-125 overflow-hidden select-none"
      style={{
        maskImage:
          'radial-gradient(ellipse 78% 82% at 52% 10%, black 8%, transparent 78%)',
        WebkitMaskImage:
          'radial-gradient(ellipse 78% 82% at 52% 10%, black 8%, transparent 78%)',
      }}
    >
      <svg
        className="hero-table-rows-motion absolute inset-x-0 top-0 h-135 w-full"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Varying column widths (96, 164, 84, 100, 92, 104) with 40px rows */}
          <pattern
            id="hero-table-grid"
            width="640"
            height="40"
            patternUnits="userSpaceOnUse"
          >
            <line
              x1="0"
              y1="40"
              x2="640"
              y2="40"
              className="stroke-gray-200/75"
              strokeWidth="1"
            />
            {[96, 260, 344, 444, 536, 640].map((x) => (
              <line
                key={x}
                x1={x}
                y1="0"
                x2={x}
                y2="40"
                className="stroke-gray-200/35"
                strokeWidth="1"
              />
            ))}
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#hero-table-grid)" />
      </svg>

      {/* Whisper-soft tinted cells drifting in lockstep with the rows */}
      <svg
        className="hero-table-cells-motion absolute inset-x-0 top-0 h-175 w-full"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="hero-table-cells"
            width="640"
            height="200"
            patternUnits="userSpaceOnUse"
          >
            <rect
              x="96"
              y="40"
              width="164"
              height="39"
              className="fill-gray-200/30"
            />
            <rect
              x="344"
              y="80"
              width="100"
              height="39"
              className="fill-gray-200/25"
            />
            <rect
              x="536"
              y="120"
              width="104"
              height="39"
              className="fill-gray-200/30"
            />
            <rect
              x="260"
              y="160"
              width="84"
              height="39"
              className="fill-gray-200/20"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#hero-table-cells)" />
      </svg>
    </div>
  )
}

function TransactionsSection() {
  const [rowHeight, setRowHeight] = React.useState<number>(40)

  const renderTransactionRow = React.useCallback((rowIndex: number) => {
    const tx = getTransactionRow(rowIndex)
    return (
      <TableRow>
        <TableCell className="font-mono text-[13px] text-gray-400">
          {numberFormat.format(rowIndex + 1)}
        </TableCell>
        <TableCell className="font-mono text-[13px] text-gray-500">
          {tx.id}
        </TableCell>
        <TableCell className="font-medium text-gray-900">
          {tx.company}
        </TableCell>
        <TableCell className="font-mono text-[13px] text-gray-900">
          {tx.share}
        </TableCell>
        <TableCell
          className={`font-mono text-[13px] ${
            tx.positiveCommission ? 'text-emerald-600' : 'text-rose-600'
          }`}
        >
          {tx.commission}
        </TableCell>
        <TableCell className="font-mono text-[13px] text-gray-500">
          {tx.price}
        </TableCell>
        <TableCell className="font-mono text-[13px] text-gray-500">
          {tx.quantity}
        </TableCell>
        <TableCell className="font-mono text-[13px] text-gray-500">
          {tx.netAmount}
        </TableCell>
        <TableCell className="font-mono text-[13px] text-gray-500">
          {tx.exchange}
        </TableCell>
        <TableCell className="font-mono text-[13px] text-gray-500">
          {tx.settled}
        </TableCell>
        {tx.extra.map((value, i) => (
          <TableCell key={i} className="font-mono text-[13px] text-gray-500">
            {value}
          </TableCell>
        ))}
      </TableRow>
    )
  }, [])

  return (
    <section aria-label="Transactions table" className="flex flex-col gap-3">
      <div className="flex h-[min(64vh,580px)] min-h-90 w-full flex-col rounded-xl border border-gray-200 p-1">
        <div className="relative isolate h-full overflow-hidden rounded-lg border border-gray-200 bg-white">
          <Table
            className="skin-clean"
            rowHeight={rowHeight}
            headerHeight={44}
            style={{ height: '100%' }}
          >
            <TableHeader>
              <TableRow>
                {TRANSACTION_COLUMNS.map((col) => (
                  <TableHead
                    key={col.key}
                    width={col.width}
                    minWidth={col.minWidth}
                    resizable={col.resizable}
                    data-align={col.align}
                  >
                    {col.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody count={ROW_COUNT}>{renderTransactionRow}</TableBody>
          </Table>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex gap-0.5 rounded-sm border border-gray-200 bg-gray-100 p-0.5"
          role="group"
          aria-label="Row density"
        >
          {DENSITIES.map((d) => (
            <button
              key={d.height}
              type="button"
              className={segBtnClass(rowHeight === d.height)}
              data-active={rowHeight === d.height}
              onClick={() => setRowHeight(d.height)}
            >
              {d.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2.5 font-mono text-xs text-gray-500 tabular-nums">
          <span>
            <strong className="font-semibold text-gray-900">
              {numberFormat.format(ROW_COUNT)}
            </strong>{' '}
            rows ×{' '}
            <strong className="font-semibold text-gray-900">
              {TRANSACTION_COLUMNS.length}
            </strong>{' '}
            columns
          </span>
        </div>
      </div>
    </section>
  )
}

function AutoSizeColumnsSection() {
  const [sortKey, setSortKey] = React.useState<SortKey>('package')
  const [sortDir, setSortDir] = React.useState<'asc' | 'desc'>('asc')

  const sortedReleases = React.useMemo(() => {
    const copy = [...INITIAL_RELEASES]
    copy.sort((a, b) => {
      const av = a[sortKey]
      const bv = b[sortKey]
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv))
      return sortDir === 'asc' ? cmp : -cmp
    })
    return copy
  }, [sortKey, sortDir])

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const sortArrow = (key: SortKey) =>
    sortKey === key ? (sortDir === 'asc' ? '↑' : '↓') : ''

  return (
    <section className="mt-24 flex flex-col gap-6">
      <div className="max-w-2xl">
        <h2 className="text-2xl font-medium tracking-tight text-gray-950">
          Auto Size columns
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-gray-500">
          Let columns flex across the available space (with optional{' '}
          <code className="font-mono text-gray-800">flex</code> weights), while
          columns with an explicit{' '}
          <code className="font-mono text-gray-800">width</code> stay fixed.
        </p>
      </div>

      <div className="flex w-full flex-col rounded-xl border border-gray-200 p-1">
        <div className="relative isolate overflow-hidden rounded-lg border border-gray-200 bg-white">
          <Table
            className="skin-clean"
            rowHeight={40}
            headerHeight={44}
            maxHeight={320}
          >
            <TableHeader>
              <TableRow>
                <TableHead flex={2}>
                  <button
                    type="button"
                    className={sortBtnClass}
                    onClick={() => toggleSort('package')}
                  >
                    Package {sortArrow('package')}
                  </button>
                </TableHead>
                <TableHead>
                  <button
                    type="button"
                    className={sortBtnClass}
                    onClick={() => toggleSort('version')}
                  >
                    Version {sortArrow('version')}
                  </button>
                </TableHead>
                <TableHead width={110}>
                  <button
                    type="button"
                    className={sortBtnClass}
                    onClick={() => toggleSort('channel')}
                  >
                    Channel {sortArrow('channel')}
                  </button>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody items={sortedReleases}>
              {(item) => {
                const tone =
                  item.channel === 'stable'
                    ? LIGHT_PILL_TONES.ok
                    : item.channel === 'beta'
                      ? LIGHT_PILL_TONES.slow
                      : LIGHT_PILL_TONES.warn
                return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium text-gray-900">
                      {item.package}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-gray-500">
                      {item.version}
                    </TableCell>
                    <TableCell className="cell-flex">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium leading-4 ${tone.pill}`}
                      >
                        <span className={`size-1.5 rounded-full ${tone.dot}`} />
                        {item.channel}
                      </span>
                    </TableCell>
                  </TableRow>
                )
              }}
            </TableBody>
          </Table>
        </div>
      </div>
    </section>
  )
}

function CustomStylingSection() {
  const renderSkinRow = React.useCallback((rowIndex: number) => {
    const row = getTelemetryRow(rowIndex)
    return (
      <TableRow>
        <TableCell data-tone="muted">{row.timestamp.slice(11)}</TableCell>
        <TableCell data-tone="strong">{row.method}</TableCell>
        <TableCell data-tone="secondary">{row.service}</TableCell>
        <TableCell>
          {row.statusCode} {row.endpoint} — {row.note}
        </TableCell>
        <TableCell data-align="right" data-tone="muted">
          {row.latencyMs}ms
        </TableCell>
      </TableRow>
    )
  }, [])

  return (
    <section className="mt-24 flex flex-col gap-6">
      <div className="max-w-2xl">
        <h2 className="text-2xl font-medium tracking-tight text-gray-950">
          Custom styling
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-gray-500">
          Incredible simple styling, custom classNames over
          <code className="font-mono text-gray-800">TableHeader</code> or
          <code className="font-mono text-gray-800">TableBody</code>
          affects only their viewport.
        </p>
      </div>

      <div className="flex h-[min(56vh,480px)] min-h-80 w-full flex-col rounded-xl border border-gray-200 p-1">
        <div className="relative isolate h-full overflow-hidden rounded-lg border border-gray-800 bg-gray-950">
          <Table
            className="skin-terminal"
            rowHeight={26}
            headerHeight={30}
            style={{ height: '100%' }}
          >
            <TableHeader>
              <TableRow>
                <TableHead width={108}>Time</TableHead>
                <TableHead width={72}>Method</TableHead>
                <TableHead width={144}>Service</TableHead>
                <TableHead width={594}>Message</TableHead>
                <TableHead width={96} data-align="right">
                  Latency
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody count={ROW_COUNT}>{renderSkinRow}</TableBody>
          </Table>
        </div>
      </div>
    </section>
  )
}

export function App() {
  return (
    <div className="relative flex min-h-full flex-col items-center bg-gray-50 px-5 pb-24 font-sans text-sm text-gray-900">
      <HeroGridBackdrop />
      <div className="relative z-10 flex w-full max-w-3xl flex-col">
        <header className="flex mt-40 flex-row gap-6">
          <div>
            <h1 className="font-medium text-5xl tracking-tight text-gray-950">
              Looptable
            </h1>
            <p className="mt-4 text-xl leading-relaxed text-gray-500 -translate-x-2">
              <span className="translate-y-[-1.5px] inline-flex items-center gap-1.5 rounded-full bg-[#eef8ff] px-2.5 py-0.5 align-middle text-xl font-medium text-[#00b8e6]">
                <svg
                  viewBox="-11.5 -10.23174 23 20.46348"
                  className="size-4.5 shrink-0"
                  aria-hidden="true"
                >
                  <circle cx="0" cy="0" r="2.05" fill="currentColor" />
                  <g stroke="currentColor" strokeWidth="1.2" fill="none">
                    <ellipse rx="11" ry="4.2" />
                    <ellipse rx="11" ry="4.2" transform="rotate(60)" />
                    <ellipse rx="11" ry="4.2" transform="rotate(120)" />
                  </g>
                </svg>
                React
              </span>
              flicker-free scrolling data tables.
              <br />
              <span className="pl-3">Fast, stylable, and resizable.</span>
            </p>
          </div>

          <div className="ml-auto flex flex-col items-center w-fit pt-1">
            <GithubButton />
            <span className="my-1.25"></span>
            <CopyPromptButton />
            <CopyInstallCommand />
          </div>
        </header>

        {/* Key metrics */}
        <section
          aria-label="Key metrics"
          className="my-15 grid grid-cols-2 gap-x-12 gap-y-10 sm:grid-cols-3 lg:grid-cols-4"
        >
          {STATS.map((stat) => (
            <div key={stat.label} className="flex flex-col gap-1.5">
              <span className="text-5xl font-medium tracking-tight text-gray-900 tabular-nums">
                {stat.value}
              </span>
              <span className="text-sm text-gray-600">{stat.label}</span>
            </div>
          ))}
        </section>

        <TransactionsSection />
        <AutoSizeColumnsSection />
        <CustomStylingSection />
      </div>
    </div>
  )
}

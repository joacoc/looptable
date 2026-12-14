export type EventStatus = 'ok' | 'slow' | 'warn' | 'error'

export interface TelemetryColumn {
  key: string
  label: string
  width: number
  minWidth?: number
  maxWidth?: number
  resizable?: boolean
  align?: 'left' | 'right'
  mono?: boolean
}

export const TELEMETRY_COLUMNS: readonly TelemetryColumn[] = [
  {
    key: 'index',
    label: '#',
    width: 84,
    resizable: false,
    align: 'right',
    mono: true,
  },
  { key: 'id', label: 'Trace ID', width: 132, minWidth: 96, mono: true },
  {
    key: 'timestamp',
    label: 'Timestamp',
    width: 186,
    minWidth: 140,
    mono: true,
  },
  { key: 'status', label: 'Status', width: 102, minWidth: 84 },
  { key: 'method', label: 'Method', width: 84, minWidth: 70, mono: true },
  { key: 'service', label: 'Service', width: 148, minWidth: 100 },
  { key: 'endpoint', label: 'Endpoint', width: 220, minWidth: 140, mono: true },
  { key: 'region', label: 'Region', width: 112, minWidth: 90, mono: true },
  {
    key: 'latency',
    label: 'Latency',
    width: 100,
    minWidth: 76,
    align: 'right',
    mono: true,
  },
  {
    key: 'cpu',
    label: 'CPU',
    width: 84,
    minWidth: 68,
    align: 'right',
    mono: true,
  },
  {
    key: 'memory',
    label: 'Memory',
    width: 98,
    minWidth: 76,
    align: 'right',
    mono: true,
  },
  {
    key: 'payload',
    label: 'Payload',
    width: 100,
    minWidth: 76,
    align: 'right',
    mono: true,
  },
  { key: 'env', label: 'Env', width: 104, minWidth: 80 },
  { key: 'owner', label: 'Owner', width: 136, minWidth: 100 },
  { key: 'commit', label: 'Commit', width: 96, minWidth: 76, mono: true },
  { key: 'note', label: 'Summary', width: 260, minWidth: 140 },
]

const SERVICES = [
  'edge-router',
  'auth-gateway',
  'billing-api',
  'query-planner',
  'search-index',
  'media-worker',
  'ledger-core',
  'notify-queue',
  'session-store',
  'metrics-ingest',
] as const

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

const ENDPOINTS = [
  '/v2/accounts/:id/balance',
  '/v2/events/batch',
  '/v1/sessions/verify',
  '/v2/search/suggest',
  '/v1/invoices/finalize',
  '/v2/webhooks/dispatch',
  '/v1/assets/upload-url',
  '/v2/metrics/rollup',
  '/v1/flags/evaluate',
  '/v2/orders/:id/state',
  '/v1/tokens/refresh',
  '/v2/exports/csv',
] as const

const REGIONS = [
  'us-east-1',
  'us-west-2',
  'eu-west-1',
  'eu-central-1',
  'ap-northeast-1',
  'sa-east-1',
] as const

const ENVS = [
  'production',
  'production',
  'production',
  'staging',
  'canary',
] as const

const OWNERS = [
  'Maya Lin',
  'Jonas Berg',
  'Priya Patel',
  'Diego Ruiz',
  'Hannah Kim',
  'Samira Osei',
  'Alex Novak',
  'Claire Sato',
] as const

const NOTES = [
  'Cache hit on warm edge shard',
  'Retried once after upstream reset',
  'Batch flushed within SLA window',
  'Cold start on regional worker pool',
  'Schema validated via compiled codec',
  'Streaming response compressed (zstd)',
  'Rate-limit bucket replenished',
  'Read replica served consistent snapshot',
] as const

const BASE_TIME = Date.UTC(2026, 11, 11, 12, 0, 0)

function mix32(n: number): number {
  let x = (n + 0x9e3779b9) | 0
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b)
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35)
  return (x ^ (x >>> 16)) >>> 0
}

export interface TelemetryRow {
  index: number
  id: string
  timestamp: string
  status: EventStatus
  statusCode: number
  method: string
  service: string
  endpoint: string
  region: string
  latencyMs: number
  cpuPct: number
  memoryMb: number
  payloadKb: number
  env: string
  owner: string
  commit: string
  note: string
}

/** Deterministic O(1) row generator — zero memory overhead even at 5M rows. */
export function getTelemetryRow(row: number): TelemetryRow {
  const h1 = mix32(row)
  const h2 = mix32(row ^ 0x517cc1b7)
  const h3 = mix32(row ^ 0x27d4eb2d)

  const bucket = h1 % 100
  let status: EventStatus
  let statusCode: number
  let latencyMs: number

  if (bucket < 74) {
    status = 'ok'
    statusCode = bucket < 64 ? 200 : 204
    latencyMs = 4 + (h2 % 48)
  } else if (bucket < 89) {
    status = 'slow'
    statusCode = 200
    latencyMs = 140 + (h2 % 380)
  } else if (bucket < 96) {
    status = 'warn'
    statusCode = bucket % 2 === 0 ? 429 : 408
    latencyMs = 80 + (h2 % 240)
  } else {
    status = 'error'
    statusCode = bucket % 2 === 0 ? 500 : 503
    latencyMs = 210 + (h2 % 690)
  }

  const ts = new Date(BASE_TIME - row * 173)
  const iso = ts.toISOString().replace('T', ' ').slice(0, 23)

  return {
    index: row + 1,
    id: `tr_${h1.toString(16).padStart(8, '0')}`,
    timestamp: iso,
    status,
    statusCode,
    method: METHODS[(h1 >>> 8) % METHODS.length],
    service: SERVICES[(h1 >>> 12) % SERVICES.length],
    endpoint: ENDPOINTS[(h2 >>> 4) % ENDPOINTS.length],
    region: REGIONS[(h2 >>> 10) % REGIONS.length],
    latencyMs,
    cpuPct: Number((8 + (h3 % 840) / 10).toFixed(1)),
    memoryMb: 64 + ((h3 >>> 8) % 960),
    payloadKb: Number((0.4 + ((h2 >>> 14) % 420) / 10).toFixed(1)),
    env: ENVS[(h3 >>> 16) % ENVS.length],
    owner: OWNERS[(h1 >>> 20) % OWNERS.length],
    commit: h3.toString(16).padStart(8, '0').slice(0, 7),
    note: NOTES[(h2 >>> 20) % NOTES.length],
  }
}

/** Plain text for clipboard TSV export, works for any off-screen cell. */
export function getTelemetryCellText(
  rowIndex: number,
  columnIndex: number,
): string {
  const row = getTelemetryRow(rowIndex)
  switch (columnIndex) {
    case 0:
      return String(row.index)
    case 1:
      return row.id
    case 2:
      return row.timestamp
    case 3:
      return `${row.statusCode} ${row.status}`
    case 4:
      return row.method
    case 5:
      return row.service
    case 6:
      return row.endpoint
    case 7:
      return row.region
    case 8:
      return `${row.latencyMs} ms`
    case 9:
      return `${row.cpuPct}%`
    case 10:
      return `${row.memoryMb} MB`
    case 11:
      return `${row.payloadKb} KB`
    case 12:
      return row.env
    case 13:
      return row.owner
    case 14:
      return row.commit
    case 15:
      return row.note
    default:
      return ''
  }
}

export interface ReleaseRow {
  id: number
  package: string
  version: string
  channel: 'stable' | 'beta' | 'canary'
  sizeKb: number
  downloads: number
  released: string
}

export const INITIAL_RELEASES: ReleaseRow[] = [
  {
    id: 1,
    package: 'looptable',
    version: '0.1.0',
    channel: 'stable',
    sizeKb: 6.4,
    downloads: 18420,
    released: '2026-12-10',
  },
  {
    id: 2,
    package: 'looptable-sun',
    version: '0.1.0-beta.2',
    channel: 'beta',
    sizeKb: 2.1,
    downloads: 4120,
    released: '2026-12-09',
  },
  {
    id: 3,
    package: 'looptable-sonic',
    version: '0.2.3',
    channel: 'stable',
    sizeKb: 3.8,
    downloads: 11290,
    released: '2026-12-06',
  },
  {
    id: 4,
    package: 'looptable-space',
    version: '0.1.4',
    channel: 'stable',
    sizeKb: 1.9,
    downloads: 9640,
    released: '2026-12-03',
  },
  {
    id: 5,
    package: 'looptable-moon',
    version: '0.0.9-canary.4',
    channel: 'canary',
    sizeKb: 8.7,
    downloads: 1380,
    released: '2026-11-29',
  },
]

const EXTRA_PACKAGES = [
  'looptable-filter',
  'looptable-pin',
  'looptable-clipboard',
  'looptable-keyboard',
  'looptable-sparkline',
  'looptable-virtual',
  'looptable-tree',
  'looptable-group',
] as const

const CHANNELS: readonly ReleaseRow['channel'][] = ['stable', 'beta', 'canary']

export function createExtraRelease(id: number): ReleaseRow {
  const h = mix32(id * 37)
  const name = EXTRA_PACKAGES[id % EXTRA_PACKAGES.length]
  const major = h % 2
  const minor = (h >>> 4) % 9
  const patch = (h >>> 8) % 15
  const channel = CHANNELS[(h >>> 12) % CHANNELS.length]
  const suffix = channel === 'stable' ? '' : `-${channel}.${1 + (h % 5)}`
  return {
    id,
    package: `${name}-${id}`,
    version: `${major}.${minor}.${patch}${suffix}`,
    channel,
    sizeKb: Number((1.2 + ((h >>> 14) % 95) / 10).toFixed(1)),
    downloads: 900 + (h % 24000),
    released: `2026-11-${String(1 + (id % 28)).padStart(2, '0')}`,
  }
}

export interface TransactionColumn {
  key: string
  label: string
  width: number
  minWidth?: number
  resizable?: boolean
  align?: 'left' | 'right'
}

export const TRANSACTION_COLUMNS: readonly TransactionColumn[] = [
  { key: 'index', label: '#', width: 96, minWidth: 72 },
  { key: 'id', label: 'Transaction ID', width: 150, minWidth: 110 },
  { key: 'company', label: 'Company', width: 230, minWidth: 150 },
  { key: 'share', label: 'Share', width: 100, minWidth: 76 },
  { key: 'commission', label: 'Commission', width: 140, minWidth: 100 },
  { key: 'price', label: 'Price', width: 140, minWidth: 100 },
  { key: 'quantity', label: 'Quantity', width: 115, minWidth: 86 },
  { key: 'netAmount', label: 'Net amount', width: 145, minWidth: 110 },
  { key: 'exchange', label: 'Exchange', width: 115, minWidth: 86 },
  { key: 'settled', label: 'Settled', width: 130, minWidth: 100 },
  { key: 'side', label: 'Side', width: 90, minWidth: 70 },
  { key: 'orderType', label: 'Order type', width: 115, minWidth: 86 },
  { key: 'status', label: 'Status', width: 110, minWidth: 86 },
  { key: 'account', label: 'Account', width: 125, minWidth: 96 },
  { key: 'desk', label: 'Desk', width: 115, minWidth: 86 },
  { key: 'sector', label: 'Sector', width: 135, minWidth: 100 },
  { key: 'currency', label: 'Currency', width: 100, minWidth: 76 },
  { key: 'fxRate', label: 'FX rate', width: 105, minWidth: 80 },
  { key: 'grossAmount', label: 'Gross amount', width: 145, minWidth: 110 },
  { key: 'tax', label: 'Tax', width: 105, minWidth: 80 },
  { key: 'clearingFee', label: 'Clearing fee', width: 120, minWidth: 90 },
  { key: 'bid', label: 'Bid', width: 130, minWidth: 96 },
  { key: 'ask', label: 'Ask', width: 130, minWidth: 96 },
  { key: 'spread', label: 'Spread', width: 105, minWidth: 80 },
  { key: 'vwap', label: 'VWAP', width: 130, minWidth: 96 },
  { key: 'slippage', label: 'Slippage', width: 110, minWidth: 84 },
  { key: 'marketCap', label: 'Market cap', width: 120, minWidth: 90 },
  { key: 'volume', label: 'Day volume', width: 120, minWidth: 90 },
  { key: 'beta', label: 'Beta', width: 90, minWidth: 70 },
  { key: 'peRatio', label: 'P/E ratio', width: 105, minWidth: 80 },
  { key: 'dividend', label: 'Div. yield', width: 105, minWidth: 80 },
  { key: 'venue', label: 'Venue', width: 100, minWidth: 76 },
  { key: 'broker', label: 'Broker', width: 145, minWidth: 105 },
  { key: 'custodian', label: 'Custodian', width: 145, minWidth: 105 },
  { key: 'clearingHouse', label: 'Clearing', width: 115, minWidth: 86 },
  { key: 'cycle', label: 'Cycle', width: 88, minWidth: 70 },
  { key: 'isin', label: 'ISIN', width: 150, minWidth: 115 },
  { key: 'cusip', label: 'CUSIP', width: 125, minWidth: 96 },
  { key: 'region', label: 'Region', width: 140, minWidth: 100 },
  { key: 'trader', label: 'Trader', width: 125, minWidth: 92 },
]

export interface TransactionRow {
  id: string
  company: string
  share: string
  commission: string
  positiveCommission: boolean
  price: string
  quantity: string
  netAmount: string
  exchange: string
  settled: string
  extra: readonly string[]
}

const SIDES = ['Buy', 'Sell'] as const
const ORDER_TYPES = ['Limit', 'Market', 'VWAP', 'TWAP', 'IOC'] as const
const TX_STATUSES = ['Settled', 'Settled', 'Filled', 'Partial'] as const
const DESKS = ['Equities', 'Prime', 'Quant', 'Macro', 'Flow'] as const
const SECTORS = [
  'Financials',
  'Consumer',
  'Consumer',
  'Financials',
  'Technology',
  'Technology',
  'Healthcare',
  'Financials',
  'Technology',
  'Technology',
  'Technology',
  'Financials',
  'Technology',
  'Healthcare',
  'Consumer',
  'Financials',
] as const
const CURRENCIES = ['USD', 'USD', 'USD', 'EUR', 'GBP', 'CHF'] as const
const FX_RATES = [
  '1.0000',
  '1.0000',
  '1.0000',
  '1.0842',
  '1.2715',
  '1.1320',
] as const
const VENUES = ['IEX', 'ARCA', 'BATS', 'EDGX', 'MEMX', 'DARK'] as const
const BROKERS = [
  'Goldman Sachs',
  'Morgan Stanley',
  'Citadel',
  'Virtu',
  'UBS',
] as const
const CUSTODIANS = [
  'BNY Mellon',
  'State Street',
  'Northern Trust',
  'Citibank',
] as const
const CLEARING = ['DTCC', 'NSCC', 'Euroclear', 'LCH'] as const
const TX_REGIONS = ['North America', 'EMEA', 'APAC'] as const
const TRADERS = [
  'M. Lin',
  'J. Berg',
  'P. Patel',
  'D. Ruiz',
  'H. Kim',
  'S. Osei',
  'A. Novak',
  'C. Sato',
] as const

const usdFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function buildExtraFields(
  index: number,
  priceValue: number,
  netValue: number,
  sectorIndex: number,
): readonly string[] {
  const h1 = mix32(index + 91)
  const h2 = mix32(index ^ 0x1b873593)
  const curIdx = h1 % CURRENCIES.length
  const taxVal = ((h2 % 4200) + 180) / 100
  const feeVal = ((h1 % 850) + 45) / 100
  const spreadBps = (0.4 + (h2 % 26) / 10).toFixed(1)
  const slippageVal = (((h1 >>> 5) % 19) - 9) / 10
  const capB = 45 + (h2 % 3100)
  const volM = (2.1 + ((h1 >>> 7) % 740) / 10).toFixed(1)
  const cusipNum = String(100000000 + (h2 % 899999999))

  return [
    SIDES[h1 & 1],
    ORDER_TYPES[(h1 >>> 2) % ORDER_TYPES.length],
    TX_STATUSES[(h1 >>> 5) % TX_STATUSES.length],
    `ACC-${1000 + (h2 % 9000)}`,
    DESKS[(h2 >>> 4) % DESKS.length],
    SECTORS[sectorIndex % SECTORS.length],
    CURRENCIES[curIdx],
    FX_RATES[curIdx],
    `$${usdFormat.format(netValue + taxVal + feeVal)}`,
    `$${usdFormat.format(taxVal)}`,
    `$${usdFormat.format(feeVal)}`,
    `$${usdFormat.format(Math.max(1, priceValue - 0.65))}`,
    `$${usdFormat.format(priceValue + 0.65)}`,
    `${spreadBps} bps`,
    `$${usdFormat.format(priceValue - 1.15)}`,
    `${slippageVal >= 0 ? '+' : ''}${slippageVal.toFixed(1)} bps`,
    capB >= 1000 ? `$${(capB / 1000).toFixed(2)}T` : `$${capB}B`,
    `${volM}M`,
    (0.65 + ((h2 >>> 10) % 145) / 100).toFixed(2),
    `${(11.2 + ((h1 >>> 12) % 420) / 10).toFixed(1)}x`,
    `${(((h2 >>> 12) % 380) / 100).toFixed(2)}%`,
    VENUES[(h1 >>> 15) % VENUES.length],
    BROKERS[(h2 >>> 15) % BROKERS.length],
    CUSTODIANS[(h1 >>> 18) % CUSTODIANS.length],
    CLEARING[(h2 >>> 18) % CLEARING.length],
    (h1 & 4) === 0 ? 'T+1' : 'T+2',
    `US${cusipNum}5`,
    cusipNum,
    TX_REGIONS[(h1 >>> 21) % TX_REGIONS.length],
    TRADERS[(h2 >>> 21) % TRADERS.length],
  ]
}

const SEED_TRANSACTIONS: readonly TransactionRow[] = [
  {
    id: 'AAPS0L',
    company: 'Chase & Co.',
    share: 'CAC',
    commission: '+$4.37',
    positiveCommission: true,
    price: '$3,509.00',
    quantity: '12.00',
    netAmount: '$4,397.00',
    exchange: 'NYSE',
    settled: '2026-12-11',
    extra: buildExtraFields(0, 3509, 4397, 0),
  },
  {
    id: 'O2KMND',
    company: 'Amazon.com Inc.',
    share: 'AMZN',
    commission: '+$5.92',
    positiveCommission: true,
    price: '$2,900.00',
    quantity: '8.80',
    netAmount: '$3,509.00',
    exchange: 'NASDAQ',
    settled: '2026-12-11',
    extra: buildExtraFields(1, 2900, 3509, 1),
  },
  {
    id: '1LP2P4',
    company: 'Procter & Gamble',
    share: 'PG',
    commission: '-$5.65',
    positiveCommission: false,
    price: '$7,978.00',
    quantity: '2.30',
    netAmount: '$2,652.00',
    exchange: 'NYSE',
    settled: '2026-12-10',
    extra: buildExtraFields(2, 7978, 2652, 2),
  },
  {
    id: 'PS9FJGL',
    company: 'Berkshire Hathaway',
    share: 'BRK',
    commission: '+$4.37',
    positiveCommission: true,
    price: '$3,116.00',
    quantity: '48.00',
    netAmount: '$6,055.00',
    exchange: 'NYSE',
    settled: '2026-12-10',
    extra: buildExtraFields(3, 3116, 6055, 3),
  },
  {
    id: 'QYR135',
    company: 'Apple Inc.',
    share: 'AAPL',
    commission: '+$38.00',
    positiveCommission: true,
    price: '$8,508.00',
    quantity: '36.00',
    netAmount: '$3,496.00',
    exchange: 'NASDAQ',
    settled: '2026-12-09',
    extra: buildExtraFields(4, 8508, 3496, 4),
  },
  {
    id: '99SLSM',
    company: 'NVIDIA Corporation',
    share: 'NVDA',
    commission: '+$1,427.00',
    positiveCommission: true,
    price: '$4,425.00',
    quantity: '18.00',
    netAmount: '$2,109.00',
    exchange: 'NASDAQ',
    settled: '2026-12-09',
    extra: buildExtraFields(5, 4425, 2109, 5),
  },
  {
    id: 'OSDJLS',
    company: 'Johnson & Johnson',
    share: 'JNJ',
    commission: '+$1,937.23',
    positiveCommission: true,
    price: '$4,038.00',
    quantity: '32.00',
    netAmount: '$7,210.00',
    exchange: 'NYSE',
    settled: '2026-12-08',
    extra: buildExtraFields(6, 4038, 7210, 6),
  },
  {
    id: '4HJK3N',
    company: 'JPMorgan',
    share: 'JPM',
    commission: '-$3.67',
    positiveCommission: false,
    price: '$3,966.00',
    quantity: '80.00',
    netAmount: '$6,432.00',
    exchange: 'NYSE',
    settled: '2026-12-08',
    extra: buildExtraFields(7, 3966, 6432, 7),
  },
]

const STOCKS = [
  ['Chase & Co.', 'CAC', 'NYSE'],
  ['Amazon.com Inc.', 'AMZN', 'NASDAQ'],
  ['Procter & Gamble', 'PG', 'NYSE'],
  ['Berkshire Hathaway', 'BRK', 'NYSE'],
  ['Apple Inc.', 'AAPL', 'NASDAQ'],
  ['NVIDIA Corporation', 'NVDA', 'NASDAQ'],
  ['Johnson & Johnson', 'JNJ', 'NYSE'],
  ['JPMorgan', 'JPM', 'NYSE'],
  ['Microsoft Corp.', 'MSFT', 'NASDAQ'],
  ['Alphabet Inc.', 'GOOGL', 'NASDAQ'],
  ['Meta Platforms', 'META', 'NASDAQ'],
  ['Visa Inc.', 'V', 'NYSE'],
  ['Broadcom Inc.', 'AVGO', 'NASDAQ'],
  ['Eli Lilly & Co.', 'LLY', 'NYSE'],
  ['Costco Wholesale', 'COST', 'NASDAQ'],
  ['Mastercard Inc.', 'MA', 'NYSE'],
] as const

const ID_ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'

function formatId(h: number): string {
  let out = ''
  let v = h
  for (let i = 0; i < 6; i++) {
    out += ID_ALPHABET[v % ID_ALPHABET.length]
    v = Math.floor(v / ID_ALPHABET.length) + ((h >>> (i * 3)) & 31)
  }
  return out
}

/** Deterministic O(1) stock transaction generator for 1M+ rows × 39 columns. */
export function getTransactionRow(index: number): TransactionRow {
  if (index < SEED_TRANSACTIONS.length) return SEED_TRANSACTIONS[index]
  const h1 = mix32(index + 17)
  const h2 = mix32(index ^ 0x45d9f3b)
  const stockIndex = h1 % STOCKS.length
  const [company, share, exchange] = STOCKS[stockIndex]
  const positiveCommission = h1 % 4 !== 0
  const commValue =
    h2 % 12 === 0 ? ((h2 % 180000) + 1200) / 100 : ((h2 % 4800) + 125) / 100
  const priceValue = (h1 % 8900) + 180
  const qtyValue = (((h2 >>> 6) % 960) + 15) / 10
  const netValue = ((h1 >>> 8) % 9200) + 420
  const day = 1 + ((h2 >>> 14) % 28)
  const month = 1 + ((h2 >>> 20) % 12)

  return {
    id: formatId(h1),
    company,
    share,
    commission: `${positiveCommission ? '+' : '-'}$${usdFormat.format(commValue)}`,
    positiveCommission,
    price: `$${usdFormat.format(priceValue)}`,
    quantity: qtyValue.toFixed(2),
    netAmount: `$${usdFormat.format(netValue)}`,
    exchange,
    settled: `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    extra: buildExtraFields(index, priceValue, netValue, stockIndex),
  }
}

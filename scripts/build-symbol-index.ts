/**
 * Builds the local symbol search index once at build/dev time — ships as
 * static JSON, not fetched at request time. Run with `pnpm build:symbols`.
 *
 * Sources: NSE (official public CSV), NASDAQ + NYSE/other (official NASDAQ
 * Trader FTP directories), Binance (public REST, no key), plus hardcoded
 * forex/commodities lists that don't change.
 */
import { writeFileSync, mkdirSync } from 'fs'
import { join } from 'path'

export interface SymbolEntry {
  symbol: string
  name: string
  ticker: string
  exchange: string
  flag: string
  currency: string
  assetClass: 'STOCK' | 'CRYPTO' | 'FOREX' | 'COMMODITY'
}

const OUT_DIR = join(__dirname, '..', 'lib', 'data', 'symbols')
mkdirSync(OUT_DIR, { recursive: true })

function writeJson(name: string, data: unknown) {
  writeFileSync(join(OUT_DIR, name), JSON.stringify(data), 'utf8')
}

// Minimal RFC4180-ish CSV line parser — handles quoted fields containing
// commas, which a naive split(',') would break on.
function parseCsvLine(line: string): string[] {
  const fields: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++ } else { inQuotes = false }
      } else cur += c
    } else {
      if (c === '"') inQuotes = true
      else if (c === ',') { fields.push(cur); cur = '' }
      else cur += c
    }
  }
  fields.push(cur)
  return fields.map(f => f.trim())
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`)
  return res.text()
}

// ─── NSE ─────────────────────────────────────────────────────────────────

async function buildNse(): Promise<SymbolEntry[]> {
  const csv = await fetchText('https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv')
  const lines = csv.split('\n').filter(l => l.trim())
  const header = parseCsvLine(lines[0]).map(h => h.trim().toUpperCase())
  const symbolIdx = header.indexOf('SYMBOL')
  const nameIdx = header.indexOf('NAME OF COMPANY')
  const seriesIdx = header.indexOf('SERIES')

  const entries: SymbolEntry[] = []
  for (const line of lines.slice(1)) {
    const cols = parseCsvLine(line)
    if (cols[seriesIdx] !== 'EQ') continue
    const symbol = cols[symbolIdx]
    const name = cols[nameIdx]
    if (!symbol || !name) continue
    entries.push({
      symbol, name, ticker: `${symbol}.NS`, exchange: 'NSE',
      flag: '🇮🇳', currency: 'INR', assetClass: 'STOCK',
    })
  }

  // Indices — not in the equity list, added manually.
  entries.push(
    { symbol: 'NIFTY50', name: 'Nifty 50', ticker: '^NSEI', exchange: 'NSE', flag: '🇮🇳', currency: 'INR', assetClass: 'STOCK' },
    { symbol: 'BANKNIFTY', name: 'Nifty Bank', ticker: '^NSEBANK', exchange: 'NSE', flag: '🇮🇳', currency: 'INR', assetClass: 'STOCK' },
    { symbol: 'SENSEX', name: 'BSE Sensex', ticker: '^BSESN', exchange: 'BSE', flag: '🇮🇳', currency: 'INR', assetClass: 'STOCK' },
  )

  // Well-known former names that no longer appear in NSE's own listing —
  // without these, a search for the name everyone actually knows finds
  // nothing, since the official data only has the current legal name.
  entries.push(
    { symbol: 'ZOMATO', name: 'Zomato (renamed to Eternal Limited, 2024)', ticker: 'ETERNAL.NS', exchange: 'NSE', flag: '🇮🇳', currency: 'INR', assetClass: 'STOCK' },
  )
  return entries
}

// ─── NASDAQ ──────────────────────────────────────────────────────────────

const NAME_SUFFIXES_RE = new RegExp(
  [
    ' - Common Stock', ' - Class [A-Z] Common Stock', ' Class [A-Z] Shares?',
    ' Common Stock', ' Ordinary Shares', ' American Depositary Shares',
    ' American Depositary Receipt', ' - Ordinary Shares', ' Depositary Shares',
  ].join('|'), 'gi'
)

function cleanName(name: string): string {
  return name.replace(NAME_SUFFIXES_RE, '').trim()
}

async function buildNasdaq(): Promise<SymbolEntry[]> {
  const txt = await fetchText('https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt')
  const lines = txt.split('\n').filter(l => l.trim())
  // Last line is a "File Creation Time" footer, first is the header.
  const dataLines = lines.slice(1, -1)

  const entries: SymbolEntry[] = []
  for (const line of dataLines) {
    const cols = line.split('|')
    const symbol = cols[0]?.trim()
    const name = cols[1]?.trim()
    const testIssue = cols[3]?.trim() // "Test Issue" column: Y/N
    if (!symbol || !name || symbol.includes('$') || testIssue === 'Y') continue
    entries.push({
      symbol, name: cleanName(name), ticker: symbol, exchange: 'NASDAQ',
      flag: '🇺🇸', currency: 'USD', assetClass: 'STOCK',
    })
  }
  return entries
}

// ─── NYSE + other listed ─────────────────────────────────────────────────

const EXCHANGE_NAMES: Record<string, string> = {
  N: 'NYSE', A: 'NYSE American', P: 'NYSE Arca', Z: 'CBOE', V: 'IEX',
}

async function buildNyse(): Promise<SymbolEntry[]> {
  const txt = await fetchText('https://www.nasdaqtrader.com/dynamic/SymDir/otherlisted.txt')
  const lines = txt.split('\n').filter(l => l.trim())
  const dataLines = lines.slice(1, -1)

  const entries: SymbolEntry[] = []
  for (const line of dataLines) {
    const cols = line.split('|')
    const symbol = cols[0]?.trim()   // ACT Symbol
    const name = cols[1]?.trim()
    const exchangeCode = cols[2]?.trim()
    const testIssue = cols[6]?.trim()
    if (!symbol || !name || symbol.includes('$') || testIssue === 'Y') continue
    entries.push({
      symbol, name: cleanName(name), ticker: symbol,
      exchange: EXCHANGE_NAMES[exchangeCode] ?? 'NYSE',
      flag: '🇺🇸', currency: 'USD', assetClass: 'STOCK',
    })
  }
  return entries
}

// ─── Crypto (Binance) ────────────────────────────────────────────────────

// Common-name lookup for the top ~200 coins by market cap / trading volume —
// falls back to the ticker itself for anything not in this list.
const CRYPTO_NAMES: Record<string, string> = {
  BTC: 'Bitcoin', ETH: 'Ethereum', BNB: 'BNB', SOL: 'Solana', XRP: 'XRP',
  DOGE: 'Dogecoin', ADA: 'Cardano', TRX: 'TRON', AVAX: 'Avalanche', SHIB: 'Shiba Inu',
  DOT: 'Polkadot', LINK: 'Chainlink', MATIC: 'Polygon', LTC: 'Litecoin', BCH: 'Bitcoin Cash',
  UNI: 'Uniswap', ICP: 'Internet Computer', NEAR: 'NEAR Protocol', APT: 'Aptos', XLM: 'Stellar',
  ATOM: 'Cosmos', ETC: 'Ethereum Classic', FIL: 'Filecoin', HBAR: 'Hedera', ARB: 'Arbitrum',
  OP: 'Optimism', VET: 'VeChain', MKR: 'Maker', INJ: 'Injective', GRT: 'The Graph',
  AAVE: 'Aave', ALGO: 'Algorand', QNT: 'Quant', SAND: 'The Sandbox', MANA: 'Decentraland',
  EGLD: 'MultiversX', THETA: 'Theta Network', FLOW: 'Flow', XTZ: 'Tezos', AXS: 'Axie Infinity',
  CHZ: 'Chiliz', KAVA: 'Kava', FTM: 'Fantom', RUNE: 'THORChain', GALA: 'Gala',
  SUI: 'Sui', PEPE: 'Pepe', WIF: 'dogwifhat', TON: 'Toncoin', SEI: 'Sei',
  DYDX: 'dYdX', CRV: 'Curve DAO', SNX: 'Synthetix', COMP: 'Compound', ENJ: 'Enjin Coin',
  BAT: 'Basic Attention Token', ZEC: 'Zcash', DASH: 'Dash', XMR: 'Monero', EOS: 'EOS',
  KSM: 'Kusama', WAVES: 'Waves', ZIL: 'Zilliqa', ONE: 'Harmony', CELO: 'Celo',
  ROSE: 'Oasis Network', ANKR: 'Ankr', LRC: 'Loopring', BAL: 'Balancer', YFI: 'yearn.finance',
  UMA: 'UMA', REN: 'Ren', KNC: 'Kyber Network', STORJ: 'Storj', SKL: 'SKALE',
  OCEAN: 'Ocean Protocol', RSR: 'Reserve Rights', CVC: 'Civic', BAND: 'Band Protocol', NKN: 'NKN',
}

async function buildCrypto(): Promise<SymbolEntry[]> {
  const res = await fetch('https://api.binance.com/api/v3/exchangeInfo')
  if (!res.ok) throw new Error(`Binance exchangeInfo → HTTP ${res.status}`)
  const json = await res.json()

  const seen = new Set<string>()
  const entries: SymbolEntry[] = []
  for (const s of json.symbols ?? []) {
    if (s.quoteAsset !== 'USDT' || s.status !== 'TRADING') continue
    const base: string = s.baseAsset
    if (seen.has(base)) continue
    seen.add(base)
    entries.push({
      symbol: base,
      name: CRYPTO_NAMES[base] ?? base,
      ticker: `${base}-USD`,
      exchange: 'CRYPTO', flag: '₿', currency: 'USD', assetClass: 'CRYPTO',
    })
  }
  return entries
}

// ─── Forex (hardcoded — pairs don't change) ──────────────────────────────

function buildForex(): SymbolEntry[] {
  const pairs: [string, string][] = [
    ['EURUSD=X', 'Euro / US Dollar'],
    ['GBPUSD=X', 'British Pound / US Dollar'],
    ['INR=X', 'US Dollar / Indian Rupee'],
    ['JPY=X', 'US Dollar / Japanese Yen'],
    ['CNY=X', 'US Dollar / Chinese Yuan'],
    ['AUDUSD=X', 'Australian Dollar / US Dollar'],
    ['CAD=X', 'US Dollar / Canadian Dollar'],
    ['CHF=X', 'US Dollar / Swiss Franc'],
    ['NZDUSD=X', 'New Zealand Dollar / US Dollar'],
    ['EURGBP=X', 'Euro / British Pound'],
    ['SGDINR=X', 'Singapore Dollar / Indian Rupee'],
  ]
  return pairs.map(([ticker, name]) => ({
    symbol: ticker.replace('=X', ''), name, ticker,
    exchange: 'Forex', flag: '💱', currency: 'USD', assetClass: 'FOREX' as const,
  }))
}

// ─── Commodities (hardcoded — futures tickers don't change) ──────────────

function buildCommodities(): SymbolEntry[] {
  const futures: [string, string][] = [
    ['GC=F', 'Gold'], ['SI=F', 'Silver'], ['CL=F', 'Crude Oil WTI'],
    ['BZ=F', 'Brent Crude Oil'], ['NG=F', 'Natural Gas'], ['HG=F', 'Copper'],
    ['ZW=F', 'Wheat'], ['ZC=F', 'Corn'], ['CT=F', 'Cotton'], ['ALI=F', 'Aluminium'],
  ]
  return futures.map(([ticker, name]) => ({
    symbol: ticker.replace('=F', ''), name, ticker,
    exchange: 'Commodities', flag: '🪙', currency: 'USD', assetClass: 'COMMODITY' as const,
  }))
}

// ─── Run ─────────────────────────────────────────────────────────────────

async function main() {
  const results: Record<string, SymbolEntry[]> = {}

  const jobs: [string, () => Promise<SymbolEntry[]> | SymbolEntry[]][] = [
    ['nse', buildNse],
    ['nasdaq', buildNasdaq],
    ['nyse', buildNyse],
    ['crypto', buildCrypto],
    ['forex', buildForex],
    ['commodities', buildCommodities],
  ]

  for (const [name, fn] of jobs) {
    try {
      results[name] = await fn()
    } catch (err) {
      console.error(`✗ ${name} failed:`, err instanceof Error ? err.message : err)
      results[name] = []
    }
  }

  for (const [name, entries] of Object.entries(results)) {
    writeJson(`${name}.json`, entries)
  }

  const total = Object.values(results).reduce((s, e) => s + e.length, 0)
  console.log('')
  console.log(`  NSE stocks:   ${results.nse.length}`)
  console.log(`  NASDAQ:       ${results.nasdaq.length}`)
  console.log(`  NYSE+others:  ${results.nyse.length}`)
  console.log(`  Crypto:       ${results.crypto.length}`)
  console.log(`  Forex:        ${results.forex.length}`)
  console.log(`  Commodities:  ${results.commodities.length}`)
  console.log(`  TOTAL:        ${total}`)
  console.log('')

  if (total < 10_000) {
    console.warn(`⚠ Total (${total}) is below the 10,000 target — check the failed sources above.`)
  }
}

main()

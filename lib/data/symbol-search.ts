import nse from './symbols/nse.json'
import nasdaq from './symbols/nasdaq.json'
import nyse from './symbols/nyse.json'
import crypto from './symbols/crypto.json'
import forex from './symbols/forex.json'
import commodities from './symbols/commodities.json'

export interface SymbolEntry {
  symbol: string
  name: string
  ticker: string
  exchange: string
  flag: string
  currency: string
  assetClass: 'STOCK' | 'CRYPTO' | 'FOREX' | 'COMMODITY'
}

// Fixed priority order per tier: Indian app → Indian results first, then
// crypto/forex/commodities (small, high-signal lists), then the much larger
// US equity directories last.
const ALL: SymbolEntry[] = [
  ...(nse as SymbolEntry[]),
  ...(crypto as SymbolEntry[]),
  ...(forex as SymbolEntry[]),
  ...(commodities as SymbolEntry[]),
  ...(nasdaq as SymbolEntry[]),
  ...(nyse as SymbolEntry[]),
]

// The raw index has no popularity/market-cap signal, so a query like "bank"
// naturally surfaces small-cap prefix matches (Bank of Baroda, BANK-USD)
// ahead of household names that only match mid-name ("HDFC Bank", "ICICI
// Bank") — those never even get scored once a tier fills up on obscure
// prefix matches first. These tickers get ranked ahead of everything else
// that matches at all, regardless of which tier they matched on.
const PRIORITY_TICKERS = new Set([
  'RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS', 'ICICIBANK.NS', 'WIPRO.NS', 'HINDUNILVR.NS', 'ITC.NS',
  'SBIN.NS', 'BHARTIARTL.NS', 'ASIANPAINT.NS', 'MARUTI.NS', 'BAJFINANCE.NS', 'TITAN.NS', 'TATASTEEL.NS',
  'TATAMOTORS.NS', 'SUNPHARMA.NS', 'NESTLEIND.NS', 'LT.NS', 'AXISBANK.NS', 'KOTAKBANK.NS', 'HCLTECH.NS',
  'TECHM.NS', 'DRREDDY.NS', 'CIPLA.NS', 'ADANIENT.NS', 'ADANIPORTS.NS', 'ADANIPOWER.NS', 'ONGC.NS',
  'POWERGRID.NS', 'NTPC.NS', 'ZOMATO.NS', 'ETERNAL.NS', 'VBL.NS',
  'AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'TSLA', 'JPM', 'V', 'WMT', 'NFLX', 'ORCL', 'AMD', 'INTC',
  'BTC-USD', 'ETH-USD', 'SOL-USD', 'BNB-USD', 'XRP-USD', 'DOGE-USD',
  // Forex/commodities lists are already small and hand-curated (11 + 10
  // entries) — every ticker in them is a "the" canonical instrument for its
  // query, e.g. "gold" should mean GC=F, not a NYSE ticker that happens to
  // literally be spelled GOLD.
  ...(forex as SymbolEntry[]).map(e => e.ticker),
  ...(commodities as SymbolEntry[]).map(e => e.ticker),
])

const STRIP_SUFFIXES = /\b(LTD|LIMITED|INC|CORP|CO|PVT|PRIVATE|INDUSTRIES|ENTERPRISE|COMPANY)\b\.?/gi

export function normalizeQuery(q: string): string {
  return q.trim().toUpperCase().replace(STRIP_SUFFIXES, '').replace(/\s+/g, ' ').trim()
}

/**
 * Ranked local search: every candidate is scored by match tier (exact →
 * symbol prefix → name prefix → name contains), with well-known tickers
 * (see PRIORITY_TICKERS) ranked ahead of all other matches regardless of
 * tier — otherwise a query like "bank" drowns HDFC/ICICI/Axis Bank (which
 * only match on "contains") under dozens of obscure prefix matches.
 */
export function searchSymbols(query: string, limit = 8): SymbolEntry[] {
  const q = normalizeQuery(query)
  if (!q) return []

  const scored: { entry: SymbolEntry; priority: number; tier: number }[] = []

  for (const entry of ALL) {
    const sym = entry.symbol.toUpperCase()
    const tick = entry.ticker.toUpperCase()
    const name = entry.name.toUpperCase()

    let tier: number
    if (sym === q || tick === q) tier = 0
    else if (sym.startsWith(q)) tier = 1
    else if (name.startsWith(q)) tier = 2
    else if (name.includes(q)) tier = 3
    else continue

    scored.push({ entry, tier, priority: PRIORITY_TICKERS.has(entry.ticker) ? 0 : 1 })
  }

  scored.sort((a, b) => a.priority - b.priority || a.tier - b.tier)

  const seen = new Set<string>()
  const results: SymbolEntry[] = []
  for (const { entry } of scored) {
    if (seen.has(entry.ticker)) continue
    seen.add(entry.ticker)
    results.push(entry)
    if (results.length >= limit) break
  }

  return results
}

export function totalIndexedSymbols(): number {
  return ALL.length
}

/** Exact match on the tradable ticker (e.g. "RELIANCE.NS", "BTC-USD", "GC=F"). */
export function findByTicker(ticker: string): SymbolEntry | undefined {
  const t = ticker.trim().toUpperCase()
  return ALL.find(e => e.ticker.toUpperCase() === t)
}

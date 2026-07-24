import type { SymbolEntry } from './symbol-search'

export type ResolvedSymbol = Pick<
  SymbolEntry,
  'ticker' | 'name' | 'exchange' | 'currency' | 'assetClass' | 'flag'
>

const STRIP_SUFFIXES = /\b(LTD|LIMITED|INC|CORP|CO|PVT|PRIVATE|INDUSTRIES|ENTERPRISE|COMPANY)\b\.?/gi

// Format guesses for already-correctly-formatted tickers that aren't in the
// local index and that the search API also came up empty on (e.g. a Yahoo
// symbol the user already knows is valid but that isn't covered anywhere).
const FORMAT_META: Array<{ test: RegExp; meta: Omit<ResolvedSymbol, 'ticker' | 'name'> }> = [
  { test: /\.NS$/, meta: { exchange: 'NSE', currency: 'INR', assetClass: 'STOCK', flag: '🇮🇳' } },
  { test: /\.BO$/, meta: { exchange: 'BSE', currency: 'INR', assetClass: 'STOCK', flag: '🇮🇳' } },
  { test: /-USD$/, meta: { exchange: 'CRYPTO', currency: 'USD', assetClass: 'CRYPTO', flag: '₿' } },
  { test: /=X$/, meta: { exchange: 'FOREX', currency: 'USD', assetClass: 'FOREX', flag: '💱' } },
  { test: /=F$/, meta: { exchange: 'COMMODITY', currency: 'USD', assetClass: 'COMMODITY', flag: '🪙' } },
]

/**
 * Resolves free-typed user input (raw ticker or company name) to a tradable
 * symbol. Goes through /api/search/symbols rather than importing the local
 * index directly — those JSON files total ~2MB and this needs to stay safe
 * to call from client code (TopBar, Research page free-text submit).
 */
export async function resolveSymbol(rawInput: string): Promise<ResolvedSymbol | null> {
  const input = rawInput.trim().toUpperCase()
  if (!input) return null

  const cleaned = input.replace(STRIP_SUFFIXES, '').replace(/\s+/g, ' ').trim()

  try {
    const res = await fetch(`/api/search/symbols?q=${encodeURIComponent(cleaned || input)}&limit=1`)
    const json = await res.json()
    const first = json?.data?.results?.[0]
    if (first) {
      return {
        ticker: first.ticker,
        name: first.name,
        exchange: first.exchange,
        currency: first.currency,
        assetClass: first.assetClass,
        flag: first.flag,
      }
    }
  } catch {
    // network unavailable — fall through to a format-based guess
  }

  const fmt = FORMAT_META.find(f => f.test.test(input))
  if (fmt) return { ticker: input, name: input, ...fmt.meta }

  return null
}
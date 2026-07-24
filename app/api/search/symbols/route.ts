export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { getUserId } from '@/lib/auth'
import { checkUserRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { searchSymbols, type SymbolEntry } from '@/lib/data/symbol-search'
import { redis } from '@/lib/redis'

const YAHOO_ASSET_CLASS: Record<string, SymbolEntry['assetClass']> = {
  EQUITY: 'STOCK', ETF: 'STOCK', INDEX: 'STOCK',
  CRYPTOCURRENCY: 'CRYPTO', CURRENCY: 'FOREX', FUTURE: 'COMMODITY',
}

function flagForYahooExchange(exchDisp: string | undefined, quoteType: string): string {
  if (quoteType === 'CRYPTOCURRENCY') return '₿'
  if (quoteType === 'CURRENCY') return '💱'
  if (quoteType === 'FUTURE') return '🪙'
  const e = (exchDisp ?? '').toUpperCase()
  if (e.includes('NSE') || e.includes('BSE')) return '🇮🇳'
  if (e.includes('LONDON')) return '🇬🇧'
  if (e.includes('FRANKFURT') || e.includes('XETRA')) return '🇩🇪'
  if (e.includes('TOKYO')) return '🇯🇵'
  return '🌏'
}

async function yahooAutocomplete(query: string): Promise<SymbolEntry[]> {
  const cacheKey = `yahoo-search:${query.toLowerCase()}`
  try {
    const cached = await redis?.get(cacheKey)
    if (cached) return cached as SymbolEntry[]
  } catch { /* Redis unavailable — fetch fresh */ }

  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=5&newsCount=0`
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
    if (!res.ok) return []
    const json = await res.json()
    const quotes: any[] = json?.quotes ?? []

    const entries: SymbolEntry[] = quotes
      .filter(q => q.symbol && (q.shortname || q.longname))
      .map(q => ({
        symbol: q.symbol,
        name: q.shortname ?? q.longname,
        ticker: q.symbol,
        exchange: q.exchDisp ?? q.exchange ?? 'Global',
        flag: flagForYahooExchange(q.exchDisp, q.quoteType),
        currency: q.currency ?? 'USD',
        assetClass: YAHOO_ASSET_CLASS[q.quoteType] ?? 'STOCK',
      }))

    try { await redis?.set(cacheKey, entries, { ex: 3600 }) } catch { /* Redis unavailable */ }
    return entries
  } catch (err) {
    console.warn('[search/symbols] Yahoo autocomplete failed:', err)
    return []
  }
}

export async function GET(req: NextRequest) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  if (!(await checkUserRateLimit(userId, 'symbol-search', 30, 60))) {
    return rateLimitResponse()
  }

  const { searchParams } = new URL(req.url)
  const q = (searchParams.get('q') ?? '').trim()
  const limit = Math.min(20, Math.max(1, parseInt(searchParams.get('limit') ?? '8', 10) || 8))

  if (!q) return NextResponse.json({ success: true, data: { results: [], source: 'local' } })

  const cacheKey = `search:${q.toLowerCase()}`
  try {
    const cached = await redis?.get(cacheKey)
    if (cached) return NextResponse.json({ success: true, data: cached })
  } catch { /* Redis unavailable — search fresh */ }

  let results = searchSymbols(q, limit)
  let source: 'local' | 'yahoo' | 'mixed' = 'local'

  if (results.length < 3 && q.length >= 2) {
    const yahooResults = await yahooAutocomplete(q)
    const existingTickers = new Set(results.map(r => r.ticker))
    const fresh = yahooResults.filter(r => !existingTickers.has(r.ticker))
    if (fresh.length > 0) {
      source = results.length > 0 ? 'mixed' : 'yahoo'
      results = [...results, ...fresh].slice(0, limit)
    }
  }

  const data = { results, source }
  try { await redis?.set(cacheKey, data, { ex: 3600 }) } catch { /* Redis unavailable */ }

  return NextResponse.json({ success: true, data })
}
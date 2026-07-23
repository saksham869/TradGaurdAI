/**
 * Unified real-time market data layer — the single entry point for live
 * price/quote data across every asset class the Research Terminal supports.
 *
 * Hard rule (per DESIGN.md honesty requirements): price/change/volume are
 * NEVER cached — every getLiveQuote() call hits the live source directly.
 * Only slow-moving data (bars for indicators, news) is cached, briefly.
 */

import { redis } from '../redis'
import { getYahooQuote, detectMarket, type MarketType } from './yahoo'
import { getBinanceTicker24h } from './binance'
import { getDailyBars, getIntradayBars } from './yahoo'
import { OHLCVBar } from './indicators'

export type LiveAssetClass = 'STOCK' | 'CRYPTO' | 'FOREX' | 'COMMODITY'

export interface LiveQuote {
  symbol: string
  displaySymbol: string
  name: string
  assetClass: LiveAssetClass
  exchange: string
  price: number
  currency: string
  change: number
  changePct: number
  open: number
  high: number
  low: number
  volume: number
  marketCap: number | null
  isMarketOpen: boolean
  lastUpdated: Date
  dataSource: 'yahoo' | 'binance' | 'fallback'
}

const BINANCE_SYMBOL_MAP: Record<string, string> = {
  'BTC-USD': 'BTCUSDT',   'ETH-USD': 'ETHUSDT',   'SOL-USD': 'SOLUSDT',
  'BNB-USD': 'BNBUSDT',   'XRP-USD': 'XRPUSDT',   'DOGE-USD': 'DOGEUSDT',
  'ADA-USD': 'ADAUSDT',   'MATIC-USD': 'MATICUSDT', 'AVAX-USD': 'AVAXUSDT',
  'DOT-USD': 'DOTUSDT',   'LINK-USD': 'LINKUSDT', 'UNI-USD': 'UNIUSDT',
  'SHIB-USD': 'SHIBUSDT',
}

function toBinanceSymbol(symbol: string): string {
  const s = symbol.toUpperCase()
  if (BINANCE_SYMBOL_MAP[s]) return BINANCE_SYMBOL_MAP[s]
  // Generic fallback: BTC-USD → BTCUSDT for any coin not in the explicit map
  if (s.endsWith('-USD')) return `${s.slice(0, -4)}USDT`
  return s.replace('-', '')
}

function assetClassFor(market: MarketType): LiveAssetClass {
  if (market === 'CRYPTO') return 'CRYPTO'
  if (market === 'FOREX') return 'FOREX'
  if (market === 'COMMODITY') return 'COMMODITY'
  return 'STOCK'
}

async function fetchBinanceQuote(symbol: string): Promise<LiveQuote> {
  const binanceSymbol = toBinanceSymbol(symbol)
  const t = await getBinanceTicker24h(binanceSymbol)
  if (!t || t.code) throw new Error(`Binance returned no data for ${binanceSymbol}`)

  const price      = parseFloat(t.lastPrice)
  const change     = parseFloat(t.priceChange)
  const changePct  = parseFloat(t.priceChangePercent)

  return {
    symbol: symbol.toUpperCase(),
    displaySymbol: symbol.toUpperCase().replace('-USD', ''),
    name: symbol.toUpperCase().replace('-USD', ''),
    assetClass: 'CRYPTO',
    exchange: 'Binance',
    price,
    currency: 'USD',
    change,
    changePct,
    open: parseFloat(t.openPrice),
    high: parseFloat(t.highPrice),
    low: parseFloat(t.lowPrice),
    volume: parseFloat(t.volume),
    marketCap: null,
    isMarketOpen: true, // crypto never closes
    lastUpdated: new Date(),
    dataSource: 'binance',
  }
}

async function fetchYahooLiveQuote(symbol: string): Promise<LiveQuote> {
  const q = await getYahooQuote(symbol)
  return {
    symbol: symbol.toUpperCase(),
    displaySymbol: symbol.toUpperCase().replace(/\.(NS|BO)$/, ''),
    name: q.name,
    assetClass: assetClassFor(q.market),
    exchange: q.exchange,
    price: q.price,
    currency: q.currency,
    change: q.change,
    changePct: q.changePct,
    open: q.open,
    high: q.high,
    low: q.low,
    volume: q.volume,
    marketCap: q.marketCap,
    isMarketOpen: q.isMarketOpen,
    lastUpdated: new Date(),
    dataSource: 'yahoo',
  }
}

/**
 * The single entry point for a live quote, routed by asset class.
 * Crypto never closes, so Binance's real-time ticker is used instead of
 * Yahoo's delayed/cached chart endpoint. Everything else — US/global
 * stocks, NSE/BSE, forex, commodities futures — goes through Yahoo.
 *
 * Never throws: on total failure (bad symbol, both sources down) resolves
 * to null so callers can show an honest "price unavailable" state instead
 * of silently falling back to made-up numbers.
 */
export async function getLiveQuote(symbol: string): Promise<LiveQuote | null> {
  const { market } = detectMarket(symbol)

  if (market === 'CRYPTO') {
    try {
      return await fetchBinanceQuote(symbol)
    } catch (binanceErr) {
      console.warn(`[market] Binance quote failed for ${symbol}, falling back to Yahoo:`, binanceErr)
      try {
        return await fetchYahooLiveQuote(symbol)
      } catch (yahooErr) {
        console.error(`[market] Yahoo fallback also failed for ${symbol}:`, yahooErr)
        return null
      }
    }
  }

  try {
    return await fetchYahooLiveQuote(symbol)
  } catch (err) {
    console.error(`[market] getLiveQuote failed for ${symbol}:`, err)
    return null
  }
}

/**
 * Historical bars for indicator calculation (EMA/RSI/VWAP) — cached 5–15
 * minutes since these don't need per-second freshness. Delegates to the
 * existing Yahoo bar fetchers where the interval/range match what those
 * already cover; generic path for anything else.
 */
export async function getHistoricalBars(
  symbol: string,
  interval: '1d' | '15m',
  range: '6mo' | '5d'
): Promise<OHLCVBar[]> {
  if (interval === '1d') return getDailyBars(symbol, 120)
  if (interval === '15m') return getIntradayBars(symbol)
  return []
}

// ─── Real-time news ─────────────────────────────────────────────────────────

export interface NewsItem {
  headline: string
  summary: string
  source: string
  publishedAt: string
  url: string
  sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL'
}

const POSITIVE_WORDS = ['surge', 'soar', 'rally', 'beat', 'upgrade', 'record', 'growth', 'gain', 'jump', 'profit', 'bullish', 'outperform']
const NEGATIVE_WORDS = ['plunge', 'slump', 'miss', 'downgrade', 'loss', 'fall', 'drop', 'crash', 'bearish', 'underperform', 'lawsuit', 'probe']

function detectSentiment(text: string): NewsItem['sentiment'] {
  const lower = text.toLowerCase()
  const pos = POSITIVE_WORDS.some(w => lower.includes(w))
  const neg = NEGATIVE_WORDS.some(w => lower.includes(w))
  if (pos && !neg) return 'POSITIVE'
  if (neg && !pos) return 'NEGATIVE'
  return 'NEUTRAL'
}

/**
 * Real news headlines from Yahoo Finance, cached 5 minutes in Redis.
 * Returns [] on any failure or when nothing is found — never a hardcoded
 * "no catalyst" placeholder string standing in for real content.
 */
export async function getRealTimeNews(symbol: string): Promise<NewsItem[]> {
  const { yahooSymbol } = detectMarket(symbol)
  const cacheKey = `news:${yahooSymbol}`

  try {
    const cached = await redis?.get(cacheKey)
    if (cached) return cached as NewsItem[]
  } catch { /* Redis unavailable — fetch fresh */ }

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/news?symbols=${encodeURIComponent(yahooSymbol)}&count=8`
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
    if (!res.ok) return []

    const json = await res.json()
    const stream: any[] = json?.data?.main?.stream ?? []

    const items: NewsItem[] = stream
      .map(item => {
        const c = item?.content
        if (!c?.title) return null
        const headline = c.title as string
        const summary  = (c.summary as string) || ''
        return {
          headline,
          summary,
          source: c.provider?.displayName ?? 'Yahoo Finance',
          publishedAt: c.pubDate ?? new Date().toISOString(),
          url: c.clickThroughUrl?.url ?? c.canonicalUrl?.url ?? '',
          sentiment: detectSentiment(`${headline} ${summary}`),
        } satisfies NewsItem
      })
      .filter((i): i is NewsItem => i !== null)

    try {
      await redis?.set(cacheKey, items, { ex: 300 })
    } catch { /* Redis unavailable */ }

    return items
  } catch (err) {
    console.warn(`[market] getRealTimeNews failed for ${symbol}:`, err)
    return []
  }
}
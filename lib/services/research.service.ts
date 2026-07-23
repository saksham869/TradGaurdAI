import { formatVolume, formatMarketCap, getDailyBars, getIntradayBars } from '../data/yahoo'
import { getLiveQuote, getRealTimeNews } from '../data/market'
import { calculateEMA, calculateRSI, calculateVWAP } from '../data/indicators'
import { callPerplexity } from '../ai/perplexity'
import { routeAITask } from '../ai/router'
import { PROMPTS } from '../ai/prompts'
import { retrieveFinancialKnowledge } from '../ai/foundry-search'
import { getRegime, homeIndex } from './regime.service'

export async function analyzeTickerParallel(symbol: string) {
  try {
    // Step 1: Live quote (real-time — Binance for crypto, Yahoo for everything
    // else, never cached). No fabricated fallback: a bad ticker or a total
    // data-source outage means an honest failure, not a made-up price.
    const quote = await getLiveQuote(symbol)
    if (!quote) {
      throw new Error(`PRICE_UNAVAILABLE: could not get a live quote for ${symbol}`)
    }

    // Bars for real technical indicators — cached briefly (not the live price).
    const [dailyBars, intradayBars] = await Promise.all([
      getDailyBars(symbol, 120).catch(() => []),
      getIntradayBars(symbol).catch(() => []),
    ])
    const dailyCloses = dailyBars.map(b => b.close)
    const indicatorsReal = dailyCloses.length >= 21 && intradayBars.length > 0
    const ema20 = dailyCloses.length >= 21 ? calculateEMA(dailyCloses, 20) : quote.price * 0.98
    const rsi   = dailyCloses.length >= 15 ? calculateRSI(dailyCloses, 14) : 50
    const vwap  = intradayBars.length > 0 ? calculateVWAP(intradayBars) : (quote.high + quote.low + quote.price) / 3

    const priceData = {
      price:       quote.price,
      changePct:   quote.changePct,
      open:        quote.open,
      high:        quote.high,
      low:         quote.low,
      volume:      quote.volume,
      avgVolume:   quote.volume, // Binance/Yahoo meta don't both expose a clean avg-volume; real volume stands in
      ema20,
      vwap,
      rsi,
      currency:    quote.currency,
      market:      quote.assetClass,
      name:        quote.name,
      exchange:    quote.exchange,
      marketCapStr: formatMarketCap(quote.marketCap, quote.currency),
      volumeStr:   formatVolume(quote.volume),
      indicatorsReal,
    }

    const currencySymbol = priceData.currency === 'INR' ? '₹' : priceData.currency === 'EUR' ? '€' : priceData.currency === 'GBP' ? '£' : priceData.currency === 'JPY' ? '¥' : '$'
    const volumeStatus = priceData.volume > priceData.avgVolume * 1.5
      ? 'HIGH (1.5x+ avg)' : priceData.volume < priceData.avgVolume * 0.7
      ? 'LOW (below avg)' : 'NORMAL'

    // Step 2: Parallel — news research (for AI context) + real headline list (for UI display)
    const [newsResearch, realNews] = await Promise.all([
      callPerplexity(PROMPTS.TICKER_NEWS_RESEARCH(symbol)).catch(() => `No recent news found for ${symbol}.`),
      getRealTimeNews(symbol),
    ])

    const [newsRes, techRes, trapRes] = await Promise.all([
      routeAITask('news_analysis', PROMPTS.TICKER_NEWS_ANALYSIS({
        symbol,
        assetClass: priceData.market === 'CRYPTO' ? 'CRYPTO' : 'STOCK',
        currentPrice: priceData.price,
        priceChange24h: priceData.changePct,
        researchContext: newsResearch,
      })).catch(() => '{}'),

      routeAITask('news_analysis', PROMPTS.TICKER_TECHNICAL({
        symbol,
        price: priceData.price,
        open: priceData.open,
        high: priceData.high,
        low: priceData.low,
        volume: priceData.volume,
        avgVolume: priceData.avgVolume,
        ema20: priceData.ema20,
        ema50: priceData.price * 0.95,
        vwap: priceData.vwap,
        rsi: priceData.rsi,
        priceChange: priceData.changePct,
      })).catch(() => '{}'),

      routeAITask('news_analysis', PROMPTS.TICKER_RETAIL_TRAP({
        symbol,
        priceChange: priceData.changePct,
        volumeStatus,
        newsSentiment: 60,
        hypeRating: 'MODERATE',
      })).catch(() => '{}'),
    ])

    const parseSafe = (text: string) => {
      try {
        const noFences = text.replace(/```json\n?|```\n?/g, '').trim()
        const s = noFences.indexOf('{'), e = noFences.lastIndexOf('}')
        return JSON.parse(s !== -1 && e > s ? noFences.slice(s, e + 1) : noFences)
      } catch { return {} }
    }

    const newsObj = parseSafe(newsRes)
    const techObj = parseSafe(techRes)
    const trapObj = parseSafe(trapRes)

    // Step 3: Azure AI Foundry IQ — knowledge retrieval BEFORE synthesis
    // 3-second timeout so it never blocks the research pipeline
    const foundryQuery = `${symbol} ${techObj.technicalBias ?? ''} ${trapObj.trapType ?? ''} trading analysis`
    const foundryTimeout = new Promise<{ available: false; results: []; citations: []; contextBlock: '' }>(
      resolve => setTimeout(() => resolve({ available: false, results: [], citations: [], contextBlock: '' }), 3000)
    )
    const foundry = await Promise.race([
      retrieveFinancialKnowledge(foundryQuery),
      foundryTimeout,
    ])

    // Step 4: Regime context for synthesis — non-blocking, best-effort
    let regimeLine = ''
    try {
      const idx    = homeIndex(symbol)
      const regime = await getRegime(idx)
      regimeLine   = `Current market regime (${idx}): ${regime.current_regime} — confidence ${(regime.confidence * 100).toFixed(0)}%. `
        + `Posterior: BULL ${((regime.posterior['BULL_TREND'] ?? 0) * 100).toFixed(0)}% / BEAR ${((regime.posterior['BEAR_TREND'] ?? 0) * 100).toFixed(0)}% / CHOP ${((regime.posterior['CHOP'] ?? 0) * 100).toFixed(0)}% / CRISIS ${((regime.posterior['CRISIS'] ?? 0) * 100).toFixed(0)}%. `
        + `Frame your recommendation accordingly.`
    } catch { /* regime unavailable — proceed without it */ }

    // Step 5: Synthesis — routes to Claude when ANTHROPIC_API_KEY set, else Azure
    const synthesisRes = await routeAITask('synthesis', PROMPTS.TICKER_SYNTHESIS({
      symbol,
      currentPrice:   priceData.price,
      newsScore:      newsObj.sentimentScore ?? 50,
      technicalBias:  techObj.technicalBias  ?? 'NEUTRAL',
      trapWarning:    trapObj.retailMistake  || 'None identified',
      trapActive:     trapObj.trapActive     || false,
      foundryContext: foundry.available ? foundry.contextBlock : undefined,
      regimeContext:  regimeLine || undefined,
    })).catch(() => '{}')

    const synthesisObj = parseSafe(synthesisRes)

    return {
      newsImpact:          newsObj,
      technicalRead:       techObj,
      retailTrapAnalysis:  trapObj,
      synthesis:           synthesisObj,
      priceAtAnalysis:     priceData.price,
      indicatorsReal:      priceData.indicatorsReal,
      // Foundry IQ grounding data — passed through to UI
      foundryIQ: {
        available:  foundry.available,
        citations:  foundry.citations,
        resultCount: foundry.results.length,
      },
      realNews: realNews,
      marketInfo: {
        name:            priceData.name,
        exchange:        priceData.exchange,
        currency:        priceData.currency,
        currencySymbol,
        market:          priceData.market,
        yahooSymbol:     quote.symbol,
        change:          quote.change,
        changePct:       priceData.changePct,
        high:            priceData.high,
        low:             priceData.low,
        volume:          priceData.volumeStr,
        marketCap:       priceData.marketCapStr,
        isMarketOpen:    quote.isMarketOpen,
        dataSource:      quote.dataSource,
        lastUpdated:     quote.lastUpdated,
      },
    }

  } catch (error) {
    console.error(`Error analyzing ticker ${symbol}:`, error)
    throw error
  }
}

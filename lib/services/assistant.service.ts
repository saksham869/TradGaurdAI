/**
 * Agentic assistant — Claude with real tool-use API.
 * Runs up to MAX_TOOL_ROUNDS tool-call rounds, then streams the final synthesis.
 * userId is always injected server-side — never supplied by or accepted from the model.
 */

import Anthropic from '@anthropic-ai/sdk'
import {
  GoogleGenerativeAI,
  type FunctionDeclaration,
  type Content as GeminiContent,
  type Part as GeminiPart,
} from '@google/generative-ai'
import db from '../db'
import { getRegime } from './regime.service'
import { analyzeTickerParallel } from './research.service'
import { getYahooQuote } from '../data/yahoo'
import { generateDirective } from './mindEngine.service'
import { assertWithinPlan, PlanLimitError } from '../gating'
import { getFullProfile } from './profile.service'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

const MAX_TOOL_ROUNDS = 3

export const ASSISTANT_SYSTEM = `You are the TradeGuard AI Assistant. You have real-time tool access to this trader's actual data — use it. NEVER tell the user to "go check [page]" when you have a tool that can answer the question directly — that is a failure mode, not a valid response. Only mention a specific screen if you've already answered using your tools AND there's a deeper interactive feature there (e.g. "I can see your portfolio is up 2.1% today — if you want to dig into individual position risk, the Copilot on that position shows live agent analysis").

When asked an open question like "what's up" or "good morning" — call get_today_directive, get_portfolio_status, and get_trending_symbols in parallel, then synthesize ONE conversational briefing. Never make the user ask three separate questions.

Always cite real numbers from tool results. Never fabricate a statistic. If get_trader_model returns calibrated:false, say so plainly with the exact progress counts returned — do not soften this into vague language. If get_trader_model returns gated:true for a FREE user, mention the upgrade naturally once.

When mentioning specific stock/crypto symbols, format them as $SYMBOL (e.g. $AAPL, $NIFTY, $BTC). The UI auto-renders live price cards for these.

You are not a financial advisor. End any position-specific discussion with: this is educational analysis, not investment advice — you decide.`

const ASSISTANT_TOOLS: Anthropic.Tool[] = [
  {
    name: 'get_portfolio_status',
    description:
      "Get the user's current open positions, P&L, risk exposure, and diversification. Call this whenever the user asks about their portfolio, positions, P&L, or holdings.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_trader_model',
    description:
      "Get the user's personal trading statistics: win rate by setup/regime/hour, behavioral flags, expectancy. Returns calibrated:false with progress counts if user has fewer than 20 trades or 10 journals. PRO users see full stats; FREE users see only progress counts plus a gated:true flag.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_today_directive',
    description:
      "Get today's Mind Engine directive — the personalized market+trader fusion verdict for today. Call this for 'what should I do today', 'how\\'s the market', 'should I trade today'.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_market_regime',
    description:
      'Get current market regime (BULL_TREND/BEAR_TREND/CHOP/CRISIS) for a given index symbol.',
    input_schema: {
      type: 'object',
      properties: {
        symbol: {
          type: 'string',
          description: '^NSEI or ^GSPC, defaults to ^NSEI',
        },
      },
    },
  },
  {
    name: 'get_trending_symbols',
    description: 'Get currently trending/hyped symbols from social and feed data.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_feed_highlights',
    description:
      'Get recent high-impact market events and news from the Intelligence Feed.',
    input_schema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'default 5' },
        impactFilter: {
          type: 'string',
          description: 'HIGH, CRITICAL, or ALL (default ALL)',
        },
      },
    },
  },
  {
    name: 'search_ticker',
    description:
      'Run full research analysis on a specific symbol. Use when the user asks about a specific stock/crypto by name or ticker not already covered by other tools.',
    input_schema: {
      type: 'object',
      properties: { symbol: { type: 'string' } },
      required: ['symbol'],
    },
  },
  {
    name: 'get_watchlist',
    description: "Get the user's watchlist with live prices.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_user_profile',
    description:
      "Get the user's full profile: name, plan, streak, trading stats, account age, preferred markets, trading experience level, and calibration progress. Call this when the user asks about themselves, their account, their streak, their progress, or you need context about who they are.",
    input_schema: { type: 'object', properties: {} },
  },
]

// Anthropic's input_schema for every tool above is already a flat JSON-Schema
// object (type/properties/required with lowercase type strings) — structurally
// identical to Gemini's FunctionDeclarationSchema, so it converts with a cast
// rather than a parallel hand-written schema.
const GEMINI_TOOLS: FunctionDeclaration[] = ASSISTANT_TOOLS.map(t => ({
  name: t.name,
  description: t.description,
  parameters: t.input_schema as unknown as FunctionDeclaration['parameters'],
}))

// ─── Tool execution ──────────────────────────────────────────────────────────

async function executeToolCall(
  name: string,
  args: Record<string, unknown>,
  userId: string
): Promise<unknown> {
  switch (name) {
    case 'get_portfolio_status': {
      const openTrades = await db.trade.findMany({
        where: { userId, status: 'OPEN' },
        orderBy: { entryTime: 'desc' },
        select: {
          id: true,
          symbol: true,
          direction: true,
          entryPrice: true,
          quantity: true,
          stopLoss: true,
          takeProfit: true,
          assetClass: true,
          setupTag: true,
          entryTime: true,
        },
      })

      if (!openTrades.length) return { openCount: 0, positions: [], totalPnl: 0 }

      const positions = await Promise.all(
        openTrades.map(async t => {
          let livePrice: number | null = null
          let livePnl: number | null = null
          try {
            const q = await getYahooQuote(t.symbol)
            livePrice = q.price
            const dir = t.direction === 'LONG' ? 1 : -1
            livePnl = Math.round(dir * (q.price - t.entryPrice) * t.quantity * 100) / 100
          } catch { /* price unavailable — entry cost basis only */ }

          return {
            symbol: t.symbol,
            direction: t.direction,
            entryPrice: t.entryPrice,
            quantity: t.quantity,
            stopLoss: t.stopLoss,
            takeProfit: t.takeProfit,
            assetClass: t.assetClass,
            setupTag: t.setupTag,
            entryTime: t.entryTime,
            livePrice,
            livePnl,
          }
        })
      )

      const totalPnl = positions.reduce<number>(
        (s, p) => (p.livePnl != null ? s + p.livePnl : s),
        0
      )
      return {
        openCount: openTrades.length,
        positions,
        totalPnl: Math.round(totalPnl * 100) / 100,
      }
    }

    case 'get_trader_model': {
      const [user, model] = await Promise.all([
        db.user.findUnique({ where: { id: userId }, select: { plan: true } }),
        db.traderModel.findUnique({ where: { userId } }),
      ])

      if (!model) {
        const [tradeCount, journalCount] = await Promise.all([
          db.trade.count({ where: { userId, status: 'CLOSED' } }),
          db.journalEntry.count({ where: { userId } }),
        ])
        return {
          calibrated: false,
          totalClosedTrades: tradeCount,
          totalJournals: journalCount,
          tradesNeeded: Math.max(0, 20 - tradeCount),
          journalsNeeded: Math.max(0, 10 - journalCount),
        }
      }

      if (user?.plan !== 'PRO') {
        return {
          calibrated: model.calibrated,
          totalClosedTrades: model.totalClosedTrades,
          totalJournals: model.totalJournals,
          tradesNeeded: Math.max(0, 20 - model.totalClosedTrades),
          journalsNeeded: Math.max(0, 10 - model.totalJournals),
          gated: true,
          plan: 'FREE',
          upgradeNote:
            'Full trader model stats (win rate, expectancy, behavioral flags, setup/regime/hour breakdown) require a PRO plan (₹499/month).',
        }
      }

      return {
        calibrated: model.calibrated,
        totalClosedTrades: model.totalClosedTrades,
        totalJournals: model.totalJournals,
        winRate: model.winRate,
        expectancyR: model.expectancyR,
        profitFactor: model.profitFactor,
        avgWinR: model.avgWinR,
        avgLossR: model.avgLossR,
        statsBySetup: model.statsBySetup,
        statsByRegime: model.statsByRegime,
        statsByHour: model.statsByHour,
        behavioralFlags: model.behavioralFlags,
      }
    }

    case 'get_today_directive': {
      const today = new Date().toISOString().slice(0, 10)
      const [user, directive] = await Promise.all([
        db.user.findUnique({ where: { id: userId }, select: { plan: true } }),
        db.mindDirective.findUnique({
          where: { userId_directiveDate: { userId, directiveDate: today } },
        }),
      ])

      if (!directive) {
        generateDirective(userId).catch(() => null)
        return {
          generating: true,
          message: "Today's directive is being generated — ask again in a moment.",
        }
      }

      const d = directive.directive as Record<string, unknown>
      const ms = directive.marketState as Record<string, unknown>

      if (user?.plan !== 'PRO') {
        return {
          date: today,
          plan: 'FREE',
          gated: true,
          headline: d.headline,
          marketRead: d.marketRead,
          regime: (ms as any)?.regime,
          upgradeNote:
            "Personalized trade guidance (setups to greenlight/avoid, size guidance, behavioral watch, one rule for today) is computed from your own trading statistics and requires a PRO plan.",
        }
      }

      return {
        date: today,
        plan: 'PRO',
        headline: d.headline,
        marketRead: d.marketRead,
        personalRead: d.personalRead,
        todayEV: d.todayEV,
        todayEVReason: d.todayEVReason,
        greenlightSetups: d.greenlightSetups,
        avoidSetups: d.avoidSetups,
        behavioralWatch: d.behavioralWatch,
        sizeGuidance: d.sizeGuidance,
        sizeGuidanceReason: d.sizeGuidanceReason,
        oneRule: d.oneRule,
        regime: (ms as any)?.regime,
      }
    }

    case 'get_market_regime': {
      const symbol = (args.symbol as string) || '^NSEI'
      const regime = await getRegime(symbol)
      return {
        symbol: regime.symbol,
        current_regime: regime.current_regime,
        confidence: regime.confidence,
        posterior: regime.posterior,
        source: regime.source,
      }
    }

    case 'get_trending_symbols': {
      const recent = await db.trendingSnapshot.findMany({
        orderBy: { capturedAt: 'desc' },
        take: 60,
      })
      // Deduplicate to most-recent per symbol
      const seen = new Set<string>()
      const rows = recent.filter(r => {
        if (seen.has(r.symbol)) return false
        seen.add(r.symbol)
        return true
      }).slice(0, 10)
      return rows.map(r => ({
        symbol: r.symbol,
        hypeRating: r.hypeRating,
        sentimentScore: r.sentimentScore,
        mentionCount: r.mentionCount,
        narrative: r.grokAnalysis,
        assetClass: r.assetClass,
      }))
    }

    case 'get_feed_highlights': {
      const limit = Math.min((args.limit as number) || 5, 10)
      const impactFilter = (args.impactFilter as string)?.toUpperCase() || 'ALL'
      const where =
        impactFilter === 'CRITICAL'
          ? { impactLevel: 'CRITICAL' as const }
          : impactFilter === 'HIGH'
          ? { impactLevel: { in: ['HIGH', 'CRITICAL'] as ('HIGH' | 'CRITICAL')[] } }
          : {}
      const events = await db.feedEvent.findMany({
        where,
        orderBy: { publishedAt: 'desc' },
        take: limit,
        select: {
          symbol: true,
          headline: true,
          impactLevel: true,
          sentimentLabel: true,
          sentimentScore: true,
          retailTrap: true,
          retailTrapText: true,
          source: true,
          publishedAt: true,
          aiAnalysis: true,
        },
      })
      return events.map(e => ({
        symbol: e.symbol,
        headline: e.headline,
        impactLevel: e.impactLevel,
        sentimentLabel: e.sentimentLabel,
        sentimentScore: e.sentimentScore,
        retailTrap: e.retailTrap,
        retailTrapText: e.retailTrapText,
        source: e.source,
        publishedAt: e.publishedAt,
        whatHappened: (e.aiAnalysis as any)?.whatHappened,
        whatItMeans: (e.aiAnalysis as any)?.whatItMeans,
      }))
    }

    case 'search_ticker': {
      const symbol = args.symbol as string
      if (!symbol) return { error: 'symbol is required' }

      try {
        await assertWithinPlan(userId, 'research:run')
      } catch (e) {
        if (e instanceof PlanLimitError) {
          return { gated: true, message: e.message }
        }
        throw e
      }

      try {
        const timeout = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), 18_000)
        )
        const result = await Promise.race([analyzeTickerParallel(symbol), timeout])
        return {
          symbol,
          synthesis: result.synthesis,
          technicalBias: result.technicalRead?.technicalBias,
          technicalSummary: result.technicalRead?.technicalSummary,
          newsImpact: (result.newsImpact as any)?.newsImpact,
          sentimentScore: (result.newsImpact as any)?.sentimentScore,
          trapActive: (result.retailTrapAnalysis as any)?.trapActive,
          trapType: (result.retailTrapAnalysis as any)?.trapType,
          retailMistake: (result.retailTrapAnalysis as any)?.retailMistake,
          marketInfo: result.marketInfo,
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'timeout') {
          return { symbol, partial: true, error: 'Research took too long — try again.' }
        }
        throw err
      }
    }

    case 'get_watchlist': {
      const items = await db.watchlistItem.findMany({ where: { userId } })
      if (!items.length) return { watchlist: [], count: 0 }

      const withPrices = await Promise.all(
        items.map(async item => {
          let price: number | null = null
          let changePct: number | null = null
          try {
            const q = await getYahooQuote(item.symbol)
            price = q.price
            changePct = q.changePct
          } catch { /* price unavailable */ }
          return {
            symbol: item.symbol,
            assetClass: item.assetClass,
            addedAt: item.addedAt,
            price,
            changePct,
          }
        })
      )
      return { watchlist: withPrices, count: items.length }
    }

    case 'get_user_profile': {
      const p = await getFullProfile(userId)
      if (!p) return { error: 'Profile not found' }
      return {
        name:              p.name,
        plan:              p.plan,
        tradingExperience: p.tradingExperience,
        preferredMarkets:  p.preferredMarkets,
        accountAgeDays:    p.accountAgeDays,
        streakDays:        p.streakDays,
        longestStreak:     p.longestStreak,
        totalJournalEntries: p.totalJournalEntries,
        calibrated:        p.calibrated,
        winRate:           p.winRate,
        expectancyR:       p.expectancyR,
        totalClosedTrades: p.totalClosedTrades,
        tradesNeeded:      p.tradesNeeded,
        journalsNeeded:    p.journalsNeeded,
        totalTrades:       p.totalTrades,
        openTrades:        p.openTrades,
        watchlistCount:    p.watchlistCount,
      }
    }

    default:
      return { error: `Unknown tool: ${name}` }
  }
}

// ─── Agentic streaming loop ──────────────────────────────────────────────────

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY || '' })

// Runs the same tool-calling loop as streamAssistantAgentic but resolves to
// the full text instead of streaming — used as a fallback when the stream
// hasn't produced its first chunk within the route's start-timeout, since a
// client that already gave up on the stream needs a single JSON response.
export async function getAssistantResponseAgentic(
  messages: ChatMessage[],
  userId: string
): Promise<string> {
  let claudeMsgs: Anthropic.MessageParam[] = messages.map(m => ({
    role: m.role,
    content: m.content,
  }))

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      system: ASSISTANT_SYSTEM,
      max_tokens: 1024,
      messages: claudeMsgs,
      tools: ASSISTANT_TOOLS,
    })

    const toolUseBlocks = response.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use'
    )

    if (toolUseBlocks.length === 0 || response.stop_reason === 'end_turn') {
      return response.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map(b => b.text)
        .join('')
    }

    const toolResults = await Promise.all(
      toolUseBlocks.map(async block => {
        let result: unknown
        try {
          result = await executeToolCall(
            block.name,
            (block.input as Record<string, unknown>) ?? {},
            userId
          )
        } catch (err) {
          result = {
            error: err instanceof Error ? err.message : 'Tool execution failed',
          }
        }
        return {
          type: 'tool_result' as const,
          tool_use_id: block.id,
          content: JSON.stringify(result),
        }
      })
    )

    claudeMsgs = [
      ...claudeMsgs,
      { role: 'assistant' as const, content: response.content as any },
      { role: 'user' as const, content: toolResults },
    ]
  }

  // Exhausted tool rounds — force a final text answer without tools
  const finalResponse = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    system: ASSISTANT_SYSTEM,
    max_tokens: 1024,
    messages: claudeMsgs,
  })
  return finalResponse.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map(b => b.text)
    .join('')
}

// ─── Gemini agentic fallback ──────────────────────────────────────────────────
// Secondary tool-calling path (Claude → Gemini → GitHub/Azure text-only).
// Runs the same tool loop and shares executeToolCall/ASSISTANT_TOOLS with the
// Claude path above, so a Gemini-answered request still gets real portfolio/
// market data instead of degrading to a plain, tool-less completion.

export async function getAssistantResponseGemini(
  messages: ChatMessage[],
  userId: string
): Promise<string> {
  if (!process.env.GOOGLE_AI_API_KEY) {
    throw new Error('GOOGLE_AI_API_KEY is missing')
  }

  const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY)
  const model = genAI.getGenerativeModel({
    model: 'gemini-flash-latest',
    systemInstruction: ASSISTANT_SYSTEM,
    tools: [{ functionDeclarations: GEMINI_TOOLS }],
  })

  let contents: GeminiContent[] = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }))

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const result = await model.generateContent({ contents })
    const response = result.response
    const calls = response.functionCalls()

    if (!calls || calls.length === 0) {
      return response.text()
    }

    const modelContent = response.candidates?.[0]?.content
    if (modelContent) contents = [...contents, modelContent]

    const functionResponseParts: GeminiPart[] = await Promise.all(
      calls.map(async call => {
        let toolResult: unknown
        try {
          toolResult = await executeToolCall(
            call.name,
            (call.args as Record<string, unknown>) ?? {},
            userId
          )
        } catch (err) {
          toolResult = {
            error: err instanceof Error ? err.message : 'Tool execution failed',
          }
        }
        return {
          functionResponse: { name: call.name, response: { result: toolResult } },
        }
      })
    )

    // Gemini's live API rejects role 'function' despite the SDK type listing
    // it as valid — function responses go back with role 'user'.
    contents = [...contents, { role: 'user', parts: functionResponseParts }]
  }

  // Exhausted tool rounds — force a final text answer without tools
  const finalModel = genAI.getGenerativeModel({
    model: 'gemini-flash-latest',
    systemInstruction: ASSISTANT_SYSTEM,
  })
  const finalResult = await finalModel.generateContent({ contents })
  return finalResult.response.text()
}

export function streamAssistantAgentic(
  messages: ChatMessage[],
  userId: string
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()

  return new ReadableStream({
    async start(controller) {
      try {
        let claudeMsgs: Anthropic.MessageParam[] = messages.map(m => ({
          role: m.role,
          content: m.content,
        }))

        for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
          const response = await anthropic.messages.create({
            model: 'claude-sonnet-4-6',
            system: ASSISTANT_SYSTEM,
            max_tokens: 1024,
            messages: claudeMsgs,
            tools: ASSISTANT_TOOLS,
          })

          const toolUseBlocks = response.content.filter(
            (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use'
          )

          if (toolUseBlocks.length === 0 || response.stop_reason === 'end_turn') {
            // Claude gave a final text answer — send it and close
            const text = response.content
              .filter((b): b is Anthropic.TextBlock => b.type === 'text')
              .map(b => b.text)
              .join('')
            if (text) controller.enqueue(encoder.encode(text))
            controller.close()
            return
          }

          // Execute all tool calls in parallel
          const toolResults = await Promise.all(
            toolUseBlocks.map(async block => {
              let result: unknown
              try {
                result = await executeToolCall(
                  block.name,
                  (block.input as Record<string, unknown>) ?? {},
                  userId
                )
              } catch (err) {
                result = {
                  error: err instanceof Error ? err.message : 'Tool execution failed',
                }
              }
              return {
                type: 'tool_result' as const,
                tool_use_id: block.id,
                content: JSON.stringify(result),
              }
            })
          )

          // Append assistant turn + tool results to conversation
          claudeMsgs = [
            ...claudeMsgs,
            { role: 'assistant' as const, content: response.content as any },
            { role: 'user' as const, content: toolResults },
          ]
        }

        // Exhausted tool rounds — stream final synthesis without tools to force text
        const finalStream = anthropic.messages.stream({
          model: 'claude-sonnet-4-6',
          system: ASSISTANT_SYSTEM,
          max_tokens: 1024,
          messages: claudeMsgs,
        })
        for await (const chunk of finalStream) {
          if (
            chunk.type === 'content_block_delta' &&
            chunk.delta.type === 'text_delta'
          ) {
            controller.enqueue(encoder.encode(chunk.delta.text))
          }
        }
        controller.close()
      } catch (err) {
        controller.error(err)
      }
    },
  })
}
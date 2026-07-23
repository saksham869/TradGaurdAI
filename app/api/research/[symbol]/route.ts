export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { analyzeTickerParallel } from '@/lib/services/research.service'
import { getUserId } from '@/lib/auth'
import { assertWithinPlan, PlanLimitError } from '@/lib/gating'
import { checkUserRateLimit, rateLimitResponse } from '@/lib/rate-limit'

export async function GET(request: NextRequest, { params }: { params: { symbol: string } }) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  // Handler-level burst limit (independent of middleware): research is AI-heavy
  if (!(await checkUserRateLimit(userId, 'research', 10, 60))) {
    return rateLimitResponse()
  }

  try {
    await assertWithinPlan(userId, 'research:run')
  } catch (e) {
    if (e instanceof PlanLimitError) {
      return NextResponse.json({ success: false, error: e.message, upgrade: true }, { status: 402 })
    }
    throw e
  }

  try {
    const symbol = params.symbol.toUpperCase()

    let degraded = false
    const result = await analyzeTickerParallel(symbol).catch((err: unknown) => {
      if (err instanceof Error && err.message === 'AI_BUDGET_EXCEEDED') {
        degraded = true
        return {
          newsImpact: {
            headline: `${symbol} — cached analysis only (AI budget reached for today).`,
            newsImpact: 'Live AI analysis unavailable. Showing last cached data.',
            sentimentScore: 50,
            sentimentLabel: 'NEUTRAL'
          },
          technicalRead: {
            trend: 'UNKNOWN',
            technicalSummary: 'Price data is current; AI narrative unavailable until tomorrow.'
          },
          retailTrapAnalysis: {
            trapActive: false,
            retailMistake: 'Analysis unavailable.',
            institutionalView: 'Analysis unavailable.'
          },
          synthesis: {
            recommendation: 'HOLD',
            recommendationReason: 'Daily AI budget exhausted — no fresh analysis available.',
          },
          priceAtAnalysis: 0
        }
      }
      // Any other failure (bad ticker, live price source down, etc.) — rethrow
      // rather than fabricate an analysis. A fake price/technical read is
      // worse than an honest error: the trader would act on invented numbers.
      throw err
    })

    const extra: Record<string, unknown> = degraded
      ? { degraded: true, degradedReason: 'Daily AI budget reached — cached data only. Full analysis resumes tomorrow.' }
      : {}

    return NextResponse.json({ success: true, data: result, ...extra })
  } catch (error) {
    const message = error instanceof Error && error.message.startsWith('PRICE_UNAVAILABLE')
      ? `Could not get a live price for ${params.symbol.toUpperCase()}. Check the ticker symbol and try again.`
      : 'Failed to analyze ticker'
    return NextResponse.json({ success: false, error: message }, { status: 502 })
  }
}

export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { getEconomicCalendar } from '@/lib/data/fmp'
import { getUserId } from '@/lib/auth'

export async function GET(request: NextRequest) {
  // Handler-level auth: middleware is a convenience layer, not the boundary
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  // Graceful degradation — no FMP key → return empty calendar (feature off)
  if (!process.env.FMP_API_KEY) {
    return NextResponse.json({ success: true, data: [] })
  }

  try {
    const { searchParams } = new URL(request.url)
    const from = searchParams.get('from') || undefined
    const to   = searchParams.get('to')   || undefined

    const calendar = await getEconomicCalendar(from, to)
    return NextResponse.json({ success: true, data: calendar })
  } catch {
    return NextResponse.json({ success: true, data: [] })
  }
}

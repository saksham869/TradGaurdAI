export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuth } from '@/lib/auth'
import db from '@/lib/db'
import { logActivity } from '@/lib/services/activity.service'

const ConfirmSchema = z.object({ confirm: z.literal('DELETE TRADES') })

// Deletes all logged trades and resets the TraderModel — journal, profile,
// and settings are untouched.
export async function DELETE(req: NextRequest) {
  const userId = await requireAuth().catch(() => null)
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  let body: unknown
  try { body = await req.json() } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 })
  }
  if (!ConfirmSchema.safeParse(body).success) {
    return NextResponse.json({ success: false, error: 'Type DELETE TRADES to confirm' }, { status: 400 })
  }

  try {
    await db.trade.deleteMany({ where: { userId } })
    await db.traderModel.updateMany({
      where: { userId },
      data: {
        totalClosedTrades: 0, calibrated: false, winRate: null, avgWinR: null,
        avgLossR: null, expectancyR: null, profitFactor: null,
        statsBySetup: {}, statsByRegime: {}, statsByHour: {}, statsAfterLoss: {}, statsAfterWin: {},
      },
    })
    logActivity(userId, 'DELETE_TRADES').catch(() => {})
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to delete trade data' }, { status: 500 })
  }
}

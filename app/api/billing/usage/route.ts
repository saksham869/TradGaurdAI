export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { getUserId } from '@/lib/auth'
import { redis } from '@/lib/redis'
import db from '@/lib/db'

// Mirrors the FREE/PRO limits enforced in lib/gating.ts — kept in sync
// manually since gating.ts doesn't export them.
const RESEARCH_LIMIT = { FREE: 5, PRO: 60 }
const WATCHLIST_LIMIT_FREE = 5

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true } })
  if (!user) return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })

  const isPro = user.plan === 'PRO'
  const today = new Date().toISOString().slice(0, 10)

  const [researchRaw, watchlistCount] = await Promise.all([
    redis.get(`research:daily:${userId}:${today}`).catch(() => null),
    db.watchlistItem.count({ where: { userId } }),
  ])
  const researchUsed = typeof researchRaw === 'number' ? researchRaw : 0

  return NextResponse.json({
    success: true,
    data: {
      research:  { used: researchUsed,   limit: isPro ? RESEARCH_LIMIT.PRO : RESEARCH_LIMIT.FREE },
      watchlist: { used: watchlistCount, limit: isPro ? null : WATCHLIST_LIMIT_FREE },
    },
  })
}

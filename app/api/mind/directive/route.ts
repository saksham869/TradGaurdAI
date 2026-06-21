export const dynamic = 'force-dynamic'
export const maxDuration = 30

import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { getUserId } from '@/lib/auth'
import { generateDirective } from '@/lib/services/mindEngine.service'

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  try {
    const user = await db.user.findUnique({
      where:  { id: userId },
      select: { timezone: true, plan: true },
    })

    const today = new Date().toISOString().slice(0, 10)

    // Non-blocking generate if missing
    const existing = await db.mindDirective.findUnique({
      where: { userId_directiveDate: { userId, directiveDate: today } },
    })

    if (!existing) {
      // Generate asynchronously — don't block the response
      generateDirective(userId).catch(() => null)
      return NextResponse.json({ success: true, data: null, generating: true })
    }

    const isPro = user?.plan === 'PRO'
    const d = existing.directive as Record<string, unknown>

    // Gate personal fields at the data layer — FREE users get market-level only
    const gatedDirective = isPro ? existing.directive : {
      headline:   d.headline,
      marketRead: d.marketRead,
      todayEV:    d.todayEV,
    }

    return NextResponse.json({
      success: true,
      data:    { ...existing, directive: gatedDirective },
      plan:    user?.plan ?? 'FREE',
      gated:   !isPro,
    })
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to fetch directive' }, { status: 500 })
  }
}

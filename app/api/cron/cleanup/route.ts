export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireCronAuth } from '@/lib/cron-auth'

export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request)
  if (denied) return denied

  try {
    const expireLimit = new Date(Date.now() - 1000 * 60 * 60 * 24 * 7) // 7 days old
    
    await db.feedEvent.deleteMany({
      where: { publishedAt: { lt: expireLimit } }
    })
    
    await db.trendingSnapshot.deleteMany({
      where: { capturedAt: { lt: expireLimit } }
    })

    return NextResponse.json({ success: true, message: 'Cleanup Completed' })
  } catch (error) {
     console.error('Cleanup Error:', error)
     return NextResponse.json({ success: false, error: 'Failed to cleanup' }, { status: 500 })
  }
}

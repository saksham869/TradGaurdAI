export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { scanTrending } from '@/lib/services/trending.service'
import { requireCronAuth } from '@/lib/cron-auth'

export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request)
  if (denied) return denied

  try {
    await scanTrending()
    return NextResponse.json({ success: true, message: 'Trending Scan Completed' })
  } catch (error) {
     console.error('Scan Trending Error:', error)
     return NextResponse.json({ success: false, error: 'Failed to scan trending' }, { status: 500 })
  }
}

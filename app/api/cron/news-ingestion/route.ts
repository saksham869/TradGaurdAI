export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { ingestNews } from '@/lib/services/feed.service'
import { requireCronAuth } from '@/lib/cron-auth'

export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request)
  if (denied) return denied

  try {
    const result = await ingestNews()
    return NextResponse.json({ success: true, data: result, message: 'News Ingested' })
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Failed to ingest news' }, { status: 500 })
  }
}

export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { generateMorningBrief } from '@/lib/services/brief.service'
import { requireCronAuth } from '@/lib/cron-auth'

export async function GET(request: NextRequest) {
  const denied = requireCronAuth(request)
  if (denied) return denied

  try {
    const brief = await generateMorningBrief()
    return NextResponse.json({ success: true, data: brief, message: 'Morning Brief Sample Created' })
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Failed to generate brief' }, { status: 500 })
  }
}

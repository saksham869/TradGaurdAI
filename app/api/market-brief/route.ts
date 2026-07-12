export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { getUserId } from '@/lib/auth'

export async function GET() {
  // Handler-level auth: middleware is a convenience layer, not the boundary
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const dateStr = new Date().toISOString().split('T')[0]
  try {
    const brief = await db.marketBrief.findUnique({
      where: { briefDate: dateStr }
    })
    
    if (!brief) {
       return NextResponse.json({ success: true, data: null, message: 'No brief generated yet for today' })
    }

    return NextResponse.json({ success: true, data: brief })
  } catch (error) {
    return NextResponse.json({ success: false, error: 'Failed to fetch market brief' }, { status: 500 })
  }
}

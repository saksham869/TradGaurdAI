export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { getUserId } from '@/lib/auth'
import db from '@/lib/db'

const FILTER_GROUPS: Record<string, string[]> = {
  signins:  ['SIGN_IN', 'SIGN_OUT'],
  profile:  ['PROFILE_UPDATE', 'AVATAR_CHANGE', 'NOTIFICATION_CHANGE'],
  security: ['SESSION_REVOKE', 'DELETE_REQUEST'],
  billing:  ['PLAN_CHANGE'],
  data:     ['DATA_EXPORT', 'DELETE_TRADES'],
}

const PAGE_SIZE = 20

export async function GET(req: NextRequest) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const filter = searchParams.get('filter') ?? 'all'
  const page   = Math.max(0, parseInt(searchParams.get('page') ?? '0', 10) || 0)

  const where = {
    userId,
    ...(filter !== 'all' && FILTER_GROUPS[filter] ? { action: { in: FILTER_GROUPS[filter] } } : {}),
  }

  const [rows, total] = await Promise.all([
    db.activityLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: page * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.activityLog.count({ where }),
  ])

  return NextResponse.json({
    success: true,
    data: {
      rows,
      page,
      hasMore: (page + 1) * PAGE_SIZE < total,
      total,
    },
  })
}

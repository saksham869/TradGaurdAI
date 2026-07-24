export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { auth, clerkClient } from '@clerk/nextjs/server'
import { requireAuth } from '@/lib/auth'
import { logActivity } from '@/lib/services/activity.service'

export async function POST() {
  const userId = await requireAuth().catch(() => null)
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  try {
    const { sessionId: currentSessionId } = auth()
    const list = await clerkClient.sessions.getSessionList({ userId })
    const others = list.data.filter(s => s.status === 'active' && s.id !== currentSessionId)

    await Promise.all(others.map(s => clerkClient.sessions.revokeSession(s.id).catch(err => {
      console.error(`[revoke-sessions] failed to revoke ${s.id}:`, err)
    })))

    logActivity(userId, 'SESSION_REVOKE', { revokedCount: others.length }).catch(() => {})

    return NextResponse.json({ success: true, revokedCount: others.length })
  } catch (error) {
    console.error('[revoke-sessions] error:', error)
    return NextResponse.json({ success: false, error: 'Failed to revoke sessions' }, { status: 500 })
  }
}

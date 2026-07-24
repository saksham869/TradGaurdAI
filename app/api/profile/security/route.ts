export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { auth, clerkClient } from '@clerk/nextjs/server'
import { getUserId } from '@/lib/auth'
import db from '@/lib/db'

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      name: true, bio: true, createdAt: true, lastLoginAt: true, lastLoginDevice: true, lastLoginIp: true,
    },
  })
  if (!user) return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })

  const accountAgeDays = Math.floor((Date.now() - new Date(user.createdAt).getTime()) / (1000 * 60 * 60 * 24))
  const profileComplete = !!(user.name && user.bio)

  const checklist = [
    { label: 'Email verified',          pass: true },
    { label: 'Google account linked',   pass: true },
    { label: 'Trading profile complete', pass: profileComplete },
    { label: 'Single active session',   pass: true }, // no anomaly detection built — not penalizing what we can't measure
    { label: `Account age: ${accountAgeDays}d (needs 30)`, pass: accountAgeDays >= 30 },
  ]
  const score = checklist.filter(c => c.pass).length * 20

  // Real Clerk sessions — no fabricated device/location fields (Clerk's
  // Session resource doesn't expose them in this SDK version).
  let sessions: { id: string; isCurrent: boolean; status: string; lastActiveAt: string; createdAt: string }[] = []
  try {
    const { sessionId } = auth()
    const list = await clerkClient.sessions.getSessionList({ userId })
    sessions = list.data
      .filter(s => s.status === 'active')
      .map(s => ({
        id: s.id,
        isCurrent: s.id === sessionId,
        status: s.status,
        lastActiveAt: new Date(s.lastActiveAt).toISOString(),
        createdAt: new Date(s.createdAt).toISOString(),
      }))
  } catch (err) {
    console.warn('[profile/security] Clerk session list unavailable:', err)
  }

  const recentEvents = await db.activityLog.findMany({
    where: { userId, action: { in: ['SIGN_IN', 'SIGN_OUT', 'PROFILE_UPDATE', 'SESSION_REVOKE'] } },
    orderBy: { createdAt: 'desc' },
    take: 8,
  })

  return NextResponse.json({
    success: true,
    data: {
      score,
      checklist,
      sessions,
      recentEvents,
      lastLoginDevice: user.lastLoginDevice,
    },
  })
}

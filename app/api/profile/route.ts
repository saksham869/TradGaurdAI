export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { clerkClient } from '@clerk/nextjs/server'
import { getUserId, requireAuth } from '@/lib/auth'
import db from '@/lib/db'
import { getFullProfile } from '@/lib/services/profile.service'
import { logActivity } from '@/lib/services/activity.service'

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  try {
    const profile = await getFullProfile(userId)
    if (!profile) return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    return NextResponse.json({ success: true, data: profile })
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to load profile' }, { status: 500 })
  }
}

// Every field a user is allowed to self-edit, across all Settings tabs.
// Anything not listed here (plan, razorpaySubId, id, email, loginCount, ...)
// is silently stripped rather than 400ing — the client never gets to set
// server-owned fields regardless of what it sends.
const UpdateSchema = z.object({
  // Profile (Tab 1)
  name:              z.string().min(1).max(100).optional(),
  bio:               z.string().max(500).nullable().optional(),
  phone:             z.string().max(30).nullable().optional(),
  location:          z.string().max(100).nullable().optional(),
  website:           z.string().max(200).nullable().optional(),

  // Trading identity (Tab 2)
  tradingExperience: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'PRO']).nullable().optional(),
  tradingStyle:      z.enum(['INTRADAY', 'SWING', 'POSITIONAL', 'SCALPER', 'ALL']).nullable().optional(),
  riskTolerance:     z.enum(['LOW', 'MEDIUM', 'HIGH']).nullable().optional(),
  investmentGoals:   z.enum(['WEALTH_BUILDING', 'INCOME', 'SPECULATION', 'LEARNING']).nullable().optional(),
  annualIncomeRange: z.string().max(20).nullable().optional(),
  tradingCapital:    z.string().max(20).nullable().optional(),
  preferredMarkets:  z.array(z.string().max(20)).max(10).optional(),
  tradingHours:      z.array(z.string().max(20)).max(10).optional(),
  cooloffEnabled:    z.boolean().optional(),
  cooloffLossR:      z.number().min(0).max(20).nullable().optional(),
  showWinRate:       z.boolean().optional(),
  showStreak:        z.boolean().optional(),

  // Notifications (Tab 4)
  notifyHighImpact:    z.boolean().optional(),
  notifyHypeAlerts:    z.boolean().optional(),
  notifyJournalRemind: z.boolean().optional(),
  notifyMorningBrief:  z.boolean().optional(),
  notifyWeeklyReport:  z.boolean().optional(),
  // notifyTiltWarning is intentionally NOT here — always on, not user-editable

  // Preferences (Tab 5)
  theme:               z.enum(['dark']).optional(), // light mode not built yet — only valid value
  currency:             z.enum(['INR', 'USD']).optional(),
  defaultMarket:        z.enum(['NSE', 'BSE', 'US', 'CRYPTO']).optional(),
  timezone:             z.string().max(50).optional(),
  defaultPositionSize:  z.string().max(20).nullable().optional(),
  defaultStopType:      z.string().max(20).nullable().optional(),
  autoLogJournal:       z.boolean().optional(),

  // Data & privacy (Tab 8)
  publicProfile:     z.boolean().optional(),
  // avatarUrl is updated via POST /api/profile/avatar, not here
})

export async function PATCH(req: NextRequest) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  let body: unknown
  try { body = await req.json() } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 })
  }

  const parsed = UpdateSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.flatten() }, { status: 422 })
  }

  const data = parsed.data as Record<string, unknown>
  if (!Object.keys(data).length) {
    return NextResponse.json({ success: false, error: 'No valid fields provided' }, { status: 400 })
  }

  try {
    const user = await db.user.update({ where: { id: userId }, data })
    logActivity(userId, 'PROFILE_UPDATE', { changedFields: Object.keys(data) }).catch(() => {})
    return NextResponse.json({ success: true, data: { id: user.id, name: user.name, bio: user.bio } })
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to update profile' }, { status: 500 })
  }
}

const DeleteSchema = z.object({ confirm: z.literal('DELETE') })

export async function DELETE(req: NextRequest) {
  // Re-validate the session inside the handler, not just via middleware.
  const userId = await requireAuth().catch(() => null)
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  let body: unknown
  try { body = await req.json() } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 })
  }
  const parsed = DeleteSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: 'Type DELETE to confirm' }, { status: 400 })
  }

  try {
    await logActivity(userId, 'DELETE_REQUEST')

    const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } })
    await db.user.update({
      where: { id: userId },
      data: {
        deletedAt: new Date(),
        email: `deleted-${userId}@tradeguard.deleted`,
        name: null, bio: null, avatarUrl: null, phone: null, location: null, website: null,
      },
    })

    // Best-effort — the DB soft-delete above is the source of truth; if
    // Clerk's own deletion fails, the account is still locked out (below).
    if (process.env.CLERK_SECRET_KEY) {
      await clerkClient.users.deleteUser(userId).catch(err => {
        console.error('[profile DELETE] Clerk deleteUser failed:', err)
      })
    }

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to delete account' }, { status: 500 })
  }
}

export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getUserId } from '@/lib/auth'
import db from '@/lib/db'
import { getFullProfile } from '@/lib/services/profile.service'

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

const UpdateSchema = z.object({
  name:              z.string().min(1).max(100).optional(),
  bio:               z.string().max(500).nullable().optional(),
  tradingExperience: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'PRO']).nullable().optional(),
  preferredMarkets:  z.array(z.string().max(20)).max(10).optional(),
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

  const { name, bio, tradingExperience, preferredMarkets } = parsed.data

  try {
    const data: Record<string, unknown> = {}
    if (name              !== undefined) data.name              = name
    if (bio               !== undefined) data.bio               = bio
    if (tradingExperience !== undefined) data.tradingExperience = tradingExperience
    if (preferredMarkets  !== undefined) data.preferredMarkets  = preferredMarkets

    if (!Object.keys(data).length) {
      return NextResponse.json({ success: false, error: 'No valid fields provided' }, { status: 400 })
    }

    const user = await db.user.update({ where: { id: userId }, data })
    return NextResponse.json({ success: true, data: { id: user.id, name: user.name, bio: user.bio } })
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to update profile' }, { status: 500 })
  }
}
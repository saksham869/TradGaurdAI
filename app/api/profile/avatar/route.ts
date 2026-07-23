export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { getUserId } from '@/lib/auth'
import db from '@/lib/db'

const MAX_BYTES = 200_000       // 200 KB after client-side compression
const ALLOWED   = ['data:image/png;base64,', 'data:image/jpeg;base64,', 'data:image/webp;base64,']

export async function POST(req: NextRequest) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  let body: { imageData?: string }
  try { body = await req.json() } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 })
  }

  const { imageData } = body
  if (!imageData || typeof imageData !== 'string') {
    return NextResponse.json({ success: false, error: 'imageData required' }, { status: 400 })
  }

  if (!ALLOWED.some(prefix => imageData.startsWith(prefix))) {
    return NextResponse.json({ success: false, error: 'Only PNG, JPEG, or WebP images allowed' }, { status: 415 })
  }

  const byteLen = Math.ceil((imageData.length - imageData.indexOf(',') - 1) * 0.75)
  if (byteLen > MAX_BYTES) {
    return NextResponse.json({ success: false, error: 'Image must be under 200 KB after compression' }, { status: 413 })
  }

  try {
    await db.user.update({ where: { id: userId }, data: { avatarUrl: imageData } })
    return NextResponse.json({ success: true, avatarUrl: imageData })
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to save avatar' }, { status: 500 })
  }
}

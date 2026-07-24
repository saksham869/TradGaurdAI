export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { getUserId } from '@/lib/auth'
import db from '@/lib/db'
import { logActivity } from '@/lib/services/activity.service'

const MAX_BYTES = 200_000       // 200 KB after client-side compression
const ALLOWED   = ['data:image/png;base64,', 'data:image/jpeg;base64,', 'data:image/webp;base64,']

// Real content check, not just trusting the declared MIME prefix — a renamed
// .exe with a spoofed data: prefix must still be rejected.
function hasValidMagicBytes(buf: Buffer): boolean {
  if (buf.length < 12) return false
  const isPng  = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8
  const isWebp = buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46
    && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  return isPng || isJpeg || isWebp
}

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

  const decoded = Buffer.from(imageData.slice(imageData.indexOf(',') + 1), 'base64')
  if (!hasValidMagicBytes(decoded)) {
    return NextResponse.json({ success: false, error: 'File content does not match a valid image format' }, { status: 415 })
  }

  try {
    await db.user.update({ where: { id: userId }, data: { avatarUrl: imageData } })
    logActivity(userId, 'AVATAR_CHANGE').catch(() => {})
    return NextResponse.json({ success: true, avatarUrl: imageData })
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to save avatar' }, { status: 500 })
  }
}

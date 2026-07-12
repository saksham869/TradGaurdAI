export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { getUserId } from '@/lib/auth'
import { pusherServer } from '@/lib/pusher-server'
import db from '@/lib/db'

/**
 * Pusher private-channel authorization.
 *
 * A client may only subscribe to `private-copilot-<tradeId>` when the
 * authenticated user actually OWNS that trade. Without this, copilot channels
 * are enumerable — any client could stream another trader's live position.
 */
export async function POST(request: NextRequest) {
  const userId = await getUserId()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const form = await request.formData()
  const socketId = String(form.get('socket_id') ?? '')
  const channel = String(form.get('channel_name') ?? '')

  if (!socketId || !channel) {
    return NextResponse.json({ error: 'Missing socket_id or channel_name' }, { status: 400 })
  }

  const copilotMatch = channel.match(/^private-copilot-(.+)$/)
  if (!copilotMatch) {
    // Only private-copilot-* channels are authorizable. Anything else is denied.
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const tradeId = copilotMatch[1]
  const trade = await db.trade.findFirst({
    where: { id: tradeId, userId },
    select: { id: true },
  })

  if (!trade) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const auth = pusherServer.authorizeChannel(socketId, channel)
  return NextResponse.json(auth)
}

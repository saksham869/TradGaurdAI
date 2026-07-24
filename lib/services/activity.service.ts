import { headers } from 'next/headers'
import { Prisma } from '@prisma/client'
import db from '../db'

export type ActivityAction =
  | 'SIGN_IN' | 'SIGN_OUT' | 'PROFILE_UPDATE' | 'AVATAR_CHANGE'
  | 'PLAN_CHANGE' | 'DATA_EXPORT' | 'SESSION_REVOKE'
  | 'NOTIFICATION_CHANGE' | 'DELETE_REQUEST' | 'DELETE_TRADES'

// Fire-and-forget by convention (callers do logActivity(...).catch(() => {})) —
// an audit-log write must never fail the request it's logging.
export async function logActivity(
  userId: string,
  action: ActivityAction,
  metadata: Prisma.InputJsonValue = {}
): Promise<void> {
  let ip: string | null = null
  try {
    const h = headers()
    ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip')
  } catch { /* headers() unavailable outside a request scope */ }

  await db.activityLog.create({
    data: { userId, action, metadata, ipAddress: ip },
  })
}

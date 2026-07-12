import { NextRequest, NextResponse } from 'next/server'

/**
 * Fail-closed cron authorization. Returns a 401 response to send back, or
 * null when the request is authorized.
 *
 * If CRON_SECRET is unset, EVERY request is rejected — a missing secret must
 * never mean open access. (Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`
 * automatically once CRON_SECRET is set in the project env.)
 */
export function requireCronAuth(request: NextRequest): NextResponse | null {
  const secret = process.env.CRON_SECRET
  const authHeader = request.headers.get('authorization')
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401 }
    )
  }
  return null
}

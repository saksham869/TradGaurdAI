import { NextResponse } from 'next/server'
import { redis } from './redis'

/**
 * Per-user fixed-window rate limiter for expensive (AI-calling) endpoints.
 *
 * Defense-in-depth behind the middleware IP limiter: this runs INSIDE the
 * route handler, keyed by authenticated userId, so it still applies even if
 * middleware were ever bypassed. Counts in Redis (cross-instance) AND in
 * local memory (works when Redis is unavailable — never fail-open on both).
 */

const memoryCounters = new Map<string, { count: number; resetAt: number }>()

function memoryCount(bucket: string, windowMs: number): number {
  const now = Date.now()
  // opportunistic cleanup so the map can't grow unbounded
  if (memoryCounters.size > 10_000) {
    memoryCounters.forEach((v, k) => {
      if (now > v.resetAt) memoryCounters.delete(k)
    })
  }
  const entry = memoryCounters.get(bucket)
  if (!entry || now > entry.resetAt) {
    memoryCounters.set(bucket, { count: 1, resetAt: now + windowMs })
    return 1
  }
  entry.count++
  return entry.count
}

export async function checkUserRateLimit(
  userId: string,
  action: string,
  max: number,
  windowSeconds: number
): Promise<boolean> {
  const windowMs = windowSeconds * 1000
  const bucket = `rl:${action}:${userId}:${Math.floor(Date.now() / windowMs)}`

  const local = memoryCount(bucket, windowMs)
  if (local > max) return false

  try {
    const count = await redis.incr(bucket)
    if (count === 1) await redis.expire(bucket, windowSeconds * 2)
    if (typeof count === 'number' && count > max) return false
  } catch {
    // Redis unavailable — the in-memory counter above already enforced
  }
  return true
}

export function rateLimitResponse(retryAfterSeconds = 60): NextResponse {
  return NextResponse.json(
    { success: false, error: 'Too many requests. Please wait a moment.' },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } }
  )
}

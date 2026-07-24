import { auth, currentUser } from '@clerk/nextjs/server'
import { headers } from 'next/headers'
import db from './db'
import { logActivity } from './services/activity.service'

// Minimal, honest UA parse — browser + OS only, no version fingerprinting.
function parseDevice(ua: string | null): string | null {
  if (!ua) return null
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Safari\//.test(ua) ? 'Safari'
    : 'Unknown browser'
  const os = /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'macOS'
    : /Android/.test(ua) ? 'Android'
    : /iPhone|iPad/.test(ua) ? 'iOS'
    : /Linux/.test(ua) ? 'Linux'
    : 'Unknown OS'
  return `${browser} · ${os}`
}

// ── Production boot assertion ────────────────────────────────────────────────
// In production the app must never run without real auth. Throw loudly at
// first import instead of silently degrading to open access. NEXT_PHASE guard
// lets `next build` complete on machines that don't hold production secrets.
if (
  process.env.NODE_ENV === 'production' &&
  process.env.NEXT_PHASE !== 'phase-production-build' &&
  !process.env.CLERK_SECRET_KEY
) {
  throw new Error(
    '[auth] FATAL: NODE_ENV=production but CLERK_SECRET_KEY is not set. ' +
      'Refusing to start with auth disabled. Set CLERK_SECRET_KEY (and ' +
      'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) in the production environment.'
  )
}

// Prototype mode: shared demo user for local development ONLY.
// Hard-coded NODE_ENV guard — in production this can never activate,
// regardless of what ALLOW_PROTOTYPE_USER is set to.
function isPrototypeModeAllowed(): boolean {
  return (
    process.env.NODE_ENV === 'development' &&
    !process.env.CLERK_SECRET_KEY &&
    process.env.ALLOW_PROTOTYPE_USER === 'true'
  )
}

export async function getSession() {
  return auth()
}

export async function getCurrentUser() {
  return currentUser()
}

// ── Clerk → DB sync ──────────────────────────────────────────────────────────
// Convention in this codebase: User.id === Clerk userId (see prisma/seed.ts).
// No webhook is wired yet, so a real Clerk user's first authenticated request
// must lazily create their User row, or every downstream query (profile,
// trades, journal) 404s against a row that never existed.
//
// Debounced in-memory (per-instance, resets on cold start — same pattern as
// the rate limiter in middleware.ts) so we don't hit the DB on every request
// for an already-synced user.
const recentlySynced = new Map<string, number>()
const SYNC_DEBOUNCE_MS = 5 * 60 * 1000

async function ensureUserSynced(userId: string): Promise<void> {
  const last = recentlySynced.get(userId)
  if (last && Date.now() - last < SYNC_DEBOUNCE_MS) return
  recentlySynced.set(userId, Date.now())

  try {
    const clerkUser = await currentUser()
    const email = clerkUser?.emailAddresses?.[0]?.emailAddress

    let ip: string | null = null
    let device: string | null = null
    try {
      const h = headers()
      ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip')
      device = parseDevice(h.get('user-agent'))
    } catch { /* headers() unavailable outside a request scope — skip */ }

    await db.user.upsert({
      where: { clerkId: userId },
      create: {
        id:              userId,
        clerkId:         userId,
        email:           email ?? `${userId}@no-email.clerk`,
        name:            clerkUser?.fullName ?? clerkUser?.firstName ?? null,
        avatarUrl:       clerkUser?.imageUrl ?? null,
        plan:            'FREE',
        onboarded:       false,
        lastLoginAt:     new Date(),
        lastLoginIp:     ip,
        lastLoginDevice: device,
        loginCount:      1,
      },
      // Only sync email/session metadata here — name/avatar are user-editable
      // in Settings once the row exists, so a login shouldn't clobber a
      // custom edit made after signup.
      update: {
        ...(email ? { email } : {}),
        lastLoginAt:     new Date(),
        lastLoginIp:     ip ?? undefined,
        lastLoginDevice: device ?? undefined,
        loginCount:      { increment: 1 },
      },
    })
    // Debounced with the same 5-min window as the upsert above — good enough
    // dedup for "don't log a SIGN_IN on every single request."
    logActivity(userId, 'SIGN_IN', { device }).catch(() => {})
  } catch (err) {
    recentlySynced.delete(userId) // allow retry on the next request
    console.error('[auth] ensureUserSynced failed', err)
  }
}

export async function getUserId(): Promise<string | null> {
  if (!process.env.CLERK_SECRET_KEY) {
    if (isPrototypeModeAllowed()) return 'user_v1_prototype'
    return null
  }
  const { userId } = auth()
  if (userId) await ensureUserSynced(userId)
  return userId
}

export async function requireAuth(): Promise<string> {
  if (!process.env.CLERK_SECRET_KEY) {
    if (isPrototypeModeAllowed()) return 'user_v1_prototype'
    throw new Error('[auth] Unauthorized — CLERK_SECRET_KEY not configured')
  }
  const { userId } = auth()
  if (!userId) throw new Error('Unauthorized')
  await ensureUserSynced(userId)
  return userId
}

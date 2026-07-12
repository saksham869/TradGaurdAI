import { auth, currentUser } from '@clerk/nextjs/server'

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

export async function getUserId(): Promise<string | null> {
  if (!process.env.CLERK_SECRET_KEY) {
    if (isPrototypeModeAllowed()) return 'user_v1_prototype'
    return null
  }
  const { userId } = auth()
  return userId
}

export async function requireAuth(): Promise<string> {
  if (!process.env.CLERK_SECRET_KEY) {
    if (isPrototypeModeAllowed()) return 'user_v1_prototype'
    throw new Error('[auth] Unauthorized — CLERK_SECRET_KEY not configured')
  }
  const { userId } = auth()
  if (!userId) throw new Error('Unauthorized')
  return userId
}

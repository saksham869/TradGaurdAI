import { Redis } from '@upstash/redis'

const url = process.env.UPSTASH_REDIS_REST_URL
const token = process.env.UPSTASH_REDIS_REST_TOKEN

if (!url || !token) {
  console.warn('⚠️ UPSTASH_REDIS environment variables are missing. Cache features are disabled.')
}

// In-memory counters for the no-Redis stub. Budget / rate-limit checks must
// still COUNT without Redis — a stub that always returns 1 is fail-open and
// disables the AI-spend circuit breaker entirely. Keys used by counters embed
// a date or window bucket, so stale entries are bounded and pruned lazily.
const stubCounters = new Map<string, number>()

export const redis = url && token
  ? new Redis({ url, token })
  : {
      get: async (key: string) => stubCounters.get(key) ?? null,
      set: async () => 'OK',
      del: async (key: string) => (stubCounters.delete(key) ? 1 : 0),
      expire: async () => 0,
      incr: async (key: string) => {
        if (stubCounters.size > 10_000) stubCounters.clear()
        const next = (stubCounters.get(key) ?? 0) + 1
        stubCounters.set(key, next)
        return next
      },
    } as unknown as Redis


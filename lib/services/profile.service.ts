import db from '../db'

export interface FullProfile {
  // User base
  id:                string
  name:              string | null
  email:             string
  plan:              string
  bio:               string | null
  avatarUrl:         string | null
  tradingExperience: string | null
  preferredMarkets:  string[]
  timezone:          string
  currency:          string
  createdAt:         Date
  accountAgeDays:    number
  razorpaySubId:     string | null
  planUpdatedAt:     Date | null
  lastLoginAt:       Date | null
  lastLoginDevice:   string | null
  loginCount:        number
  // PsychProfile
  streakDays:        number
  longestStreak:     number
  totalJournalEntries: number
  dominantTag:       string | null
  // TraderModel
  calibrated:        boolean
  winRate:           number | null
  expectancyR:       number | null
  totalClosedTrades: number
  totalJournals:     number
  tradesNeeded:      number
  journalsNeeded:    number
  // Trade summary
  totalTrades:       number
  openTrades:        number
  // Watchlist
  watchlistCount:    number
}

export async function getFullProfile(userId: string): Promise<FullProfile | null> {
  const [user, psychProfile, traderModel, tradeCounts, watchlistCount] = await Promise.all([
    db.user.findUnique({
      where:  { id: userId },
      select: {
        id: true, name: true, email: true, plan: true,
        bio: true, avatarUrl: true, tradingExperience: true,
        preferredMarkets: true, timezone: true, currency: true,
        createdAt: true, razorpaySubId: true, planUpdatedAt: true,
        lastLoginAt: true, lastLoginDevice: true, loginCount: true,
      },
    }),
    db.psychProfile.findUnique({ where: { userId } }),
    db.traderModel.findUnique({ where: { userId } }),
    db.trade.groupBy({
      by:    ['status'],
      where: { userId },
      _count: true,
    }),
    db.watchlistItem.count({ where: { userId } }),
  ])

  if (!user) return null

  const totalTrades = tradeCounts.reduce((s, g) => s + g._count, 0)
  const openTrades  = tradeCounts.find(g => g.status === 'OPEN')?._count ?? 0
  const accountAgeDays = Math.floor(
    (Date.now() - new Date(user.createdAt).getTime()) / (1000 * 60 * 60 * 24)
  )

  const totalClosedTrades = traderModel?.totalClosedTrades ?? 0
  const totalJournals     = traderModel?.totalJournals ?? 0

  return {
    id:                user.id,
    name:              user.name,
    email:             user.email,
    plan:              user.plan,
    bio:               user.bio,
    avatarUrl:         user.avatarUrl,
    tradingExperience: user.tradingExperience,
    preferredMarkets:  Array.isArray(user.preferredMarkets) ? user.preferredMarkets as string[] : [],
    timezone:          user.timezone,
    currency:          user.currency,
    createdAt:         user.createdAt,
    accountAgeDays,
    razorpaySubId:     user.razorpaySubId,
    planUpdatedAt:     user.planUpdatedAt,
    lastLoginAt:       user.lastLoginAt,
    lastLoginDevice:   user.lastLoginDevice,
    loginCount:        user.loginCount,
    streakDays:        psychProfile?.streakDays    ?? 0,
    longestStreak:     psychProfile?.longestStreak ?? 0,
    totalJournalEntries: psychProfile?.totalEntries ?? 0,
    dominantTag:       psychProfile?.dominantTag   ?? null,
    calibrated:        traderModel?.calibrated     ?? false,
    winRate:           traderModel?.winRate        ?? null,
    expectancyR:       traderModel?.expectancyR    ?? null,
    totalClosedTrades,
    totalJournals,
    tradesNeeded:      Math.max(0, 20 - totalClosedTrades),
    journalsNeeded:    Math.max(0, 10 - totalJournals),
    totalTrades,
    openTrades,
    watchlistCount,
  }
}
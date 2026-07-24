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

  // Contact (Tab 1)
  phone:    string | null
  location: string | null
  website:  string | null

  // Trading identity (Tab 2)
  tradingStyle:      string | null
  riskTolerance:     string | null
  investmentGoals:   string | null
  annualIncomeRange: string | null
  tradingCapital:    string | null
  tradingHours:      string[]
  cooloffEnabled:    boolean
  cooloffLossR:      number | null
  showWinRate:       boolean
  showStreak:        boolean

  // Notifications (Tab 4)
  notifyHighImpact:    boolean
  notifyHypeAlerts:    boolean
  notifyJournalRemind: boolean
  notifyTiltWarning:   boolean
  notifyMorningBrief:  boolean
  notifyWeeklyReport:  boolean

  // Preferences (Tab 5)
  theme:               string
  defaultMarket:       string
  defaultPositionSize: string | null
  defaultStopType:     string | null
  autoLogJournal:      boolean

  // Data & privacy (Tab 8)
  publicProfile:  boolean
  lastExportedAt: Date | null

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
        phone: true, location: true, website: true,
        tradingStyle: true, riskTolerance: true, investmentGoals: true,
        annualIncomeRange: true, tradingCapital: true, tradingHours: true,
        cooloffEnabled: true, cooloffLossR: true, showWinRate: true, showStreak: true,
        notifyHighImpact: true, notifyHypeAlerts: true, notifyJournalRemind: true,
        notifyTiltWarning: true, notifyMorningBrief: true, notifyWeeklyReport: true,
        theme: true, defaultMarket: true, defaultPositionSize: true,
        defaultStopType: true, autoLogJournal: true,
        publicProfile: true, lastExportedAt: true,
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

  const asStringArray = (v: unknown): string[] => Array.isArray(v) ? v as string[] : []

  return {
    id:                user.id,
    name:              user.name,
    email:             user.email,
    plan:              user.plan,
    bio:               user.bio,
    avatarUrl:         user.avatarUrl,
    tradingExperience: user.tradingExperience,
    preferredMarkets:  asStringArray(user.preferredMarkets),
    timezone:          user.timezone,
    currency:          user.currency,
    createdAt:         user.createdAt,
    accountAgeDays,
    razorpaySubId:     user.razorpaySubId,
    planUpdatedAt:     user.planUpdatedAt,
    lastLoginAt:       user.lastLoginAt,
    lastLoginDevice:   user.lastLoginDevice,
    loginCount:        user.loginCount,

    phone:    user.phone,
    location: user.location,
    website:  user.website,

    tradingStyle:      user.tradingStyle,
    riskTolerance:     user.riskTolerance,
    investmentGoals:   user.investmentGoals,
    annualIncomeRange: user.annualIncomeRange,
    tradingCapital:    user.tradingCapital,
    tradingHours:      asStringArray(user.tradingHours),
    cooloffEnabled:    user.cooloffEnabled,
    cooloffLossR:      user.cooloffLossR,
    showWinRate:       user.showWinRate,
    showStreak:        user.showStreak,

    notifyHighImpact:    user.notifyHighImpact,
    notifyHypeAlerts:    user.notifyHypeAlerts,
    notifyJournalRemind: user.notifyJournalRemind,
    notifyTiltWarning:   user.notifyTiltWarning,
    notifyMorningBrief:  user.notifyMorningBrief,
    notifyWeeklyReport:  user.notifyWeeklyReport,

    theme:               user.theme,
    defaultMarket:       user.defaultMarket,
    defaultPositionSize: user.defaultPositionSize,
    defaultStopType:     user.defaultStopType,
    autoLogJournal:      user.autoLogJournal,

    publicProfile:  user.publicProfile,
    lastExportedAt: user.lastExportedAt,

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

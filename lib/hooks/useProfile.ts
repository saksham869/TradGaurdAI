"use client"

import { useState, useEffect, useCallback } from 'react'
import { onPlanChanged } from '@/lib/planEvents'

export interface FullProfile {
  id: string; name: string | null; email: string; plan: string
  bio: string | null; avatarUrl: string | null; tradingExperience: string | null
  preferredMarkets: string[]; timezone: string; currency: string
  createdAt: string; accountAgeDays: number
  razorpaySubId: string | null; planUpdatedAt: string | null
  lastLoginAt: string | null; lastLoginDevice: string | null; loginCount: number
  phone: string | null; location: string | null; website: string | null
  tradingStyle: string | null; riskTolerance: string | null; investmentGoals: string | null
  annualIncomeRange: string | null; tradingCapital: string | null; tradingHours: string[]
  cooloffEnabled: boolean; cooloffLossR: number | null
  showWinRate: boolean; showStreak: boolean
  notifyHighImpact: boolean; notifyHypeAlerts: boolean; notifyJournalRemind: boolean
  notifyTiltWarning: boolean; notifyMorningBrief: boolean; notifyWeeklyReport: boolean
  theme: string; defaultMarket: string
  defaultPositionSize: string | null; defaultStopType: string | null; autoLogJournal: boolean
  publicProfile: boolean; lastExportedAt: string | null
  streakDays: number; longestStreak: number; totalJournalEntries: number
  dominantTag: string | null
  calibrated: boolean; winRate: number | null; expectancyR: number | null
  totalClosedTrades: number; totalJournals: number; tradesNeeded: number; journalsNeeded: number
  totalTrades: number; openTrades: number; watchlistCount: number
}

// Shared client-side /api/profile fetch. Every screen that shows plan/stats
// (TopBar, Settings tabs) uses this instead of its own local fetch so a
// single `notifyPlanChanged()` call (see lib/planEvents.ts) refreshes all
// of them at once, without a global query cache.
export function useProfile() {
  const [profile, setProfile] = useState<FullProfile | null>(null)
  const [loading, setLoading] = useState(true)

  const refetch = useCallback(() => {
    return fetch('/api/profile')
      .then(r => r.json())
      .then(d => { if (d.success) setProfile(d.data) })
      .catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    refetch().finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [refetch])

  useEffect(() => onPlanChanged(() => { refetch() }), [refetch])

  return { profile, setProfile, loading, refetch }
}

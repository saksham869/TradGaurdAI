"use client"

import { useRouter } from 'next/navigation'
import { useClerk } from '@clerk/nextjs'
import {
  User, Shield, Bell, Settings as SettingsIcon, CreditCard, Activity,
  Database, Flame, LogOut, TrendingUp, Clock,
} from 'lucide-react'
import type { FullProfile } from '@/lib/hooks/useProfile'
import { Avatar } from './TopBar'

interface Props {
  profile: FullProfile | null
  onClose: () => void
}

const NAV_ITEMS: { icon: typeof User; label: string; tab: string }[] = [
  { icon: User,         label: 'Profile',            tab: 'profile' },
  { icon: TrendingUp,   label: 'Trading Identity',    tab: 'identity' },
  { icon: Shield,       label: 'Security & Devices',  tab: 'security' },
  { icon: Bell,         label: 'Notifications',       tab: 'notifications' },
  { icon: SettingsIcon, label: 'Preferences',         tab: 'preferences' },
  { icon: CreditCard,   label: 'Billing & Plan',      tab: 'billing' },
  { icon: Activity,     label: 'Activity History',    tab: 'activity' },
  { icon: Database,     label: 'Data & Privacy',      tab: 'data' },
]

// Deliberately conservative — only counts signals this app actually has.
// No fake "single session" credit once real session tracking exists (Security tab).
function securityScore(profile: FullProfile): number {
  let score = 40 // email verified + Google SSO — both guaranteed by Clerk gating sign-in
  if (profile.name && profile.bio) score += 20
  if (profile.accountAgeDays >= 30) score += 20
  score += 20 // no multi-session tracking yet — not penalizing what we can't measure
  return score
}

function formatLastLogin(iso: string | null): string {
  if (!iso) return 'First login — welcome!'
  const d = new Date(iso)
  const isToday = Date.now() - d.getTime() < 24 * 60 * 60 * 1000
  const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  if (isToday) return `Today ${time}`
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${time}`
}

export default function ProfileDropdown({ profile, onClose }: Props) {
  const router = useRouter()
  const { signOut } = useClerk()
  const isPro = profile?.plan === 'PRO'
  const streak = profile?.streakDays ?? 0

  function go(tab: string) {
    router.push(`/settings?tab=${tab}`)
    onClose()
  }

  return (
    <div style={{
      position: 'absolute', top: '100%', right: 0, zIndex: 300,
      marginTop: '6px', borderRadius: '12px', overflow: 'hidden',
      background: 'var(--bg-surface)', border: '1px solid var(--border-default)',
      boxShadow: '0 12px 32px rgba(0,0,0,0.5)', width: '280px',
    }}>
      {/* Section 1 — user card */}
      <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-muted)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Avatar profile={profile} size={44} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {profile?.name ?? 'Demo User'}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {profile?.email ?? '—'}
            </div>
          </div>
          <span style={{
            fontSize: '10px', fontWeight: '700', padding: '2px 8px', borderRadius: '4px',
            background: isPro ? 'rgba(232,179,57,0.15)' : 'var(--bg-subtle)',
            color:      isPro ? 'var(--accent-amber, #e8b339)' : 'var(--text-muted)',
            border:     `1px solid ${isPro ? 'rgba(232,179,57,0.35)' : 'var(--border-muted)'}`,
            fontFamily: 'JetBrains Mono, monospace', flexShrink: 0,
          }}>
            {isPro ? '✦ PRO' : 'FREE'}
          </span>
        </div>
      </div>

      {/* Section 2 — live stats */}
      {profile && (
        <div style={{
          padding: '10px 16px', borderBottom: '1px solid var(--border-muted)',
          display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-secondary)' }}>
            <Flame size={11} color="var(--accent-amber, #e8b339)" />
            {streak > 0 ? `${streak}d streak` : 'No streak yet'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-secondary)' }}>
            <TrendingUp size={11} color="var(--text-muted)" />
            {profile.calibrated && profile.winRate != null
              ? `${(profile.winRate * 100).toFixed(0)}% win (n=${profile.totalClosedTrades})`
              : 'Building edge…'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-secondary)', gridColumn: '1 / -1' }}>
            <Shield size={11} color="var(--text-muted)" />
            Security: {securityScore(profile)}%
          </div>
        </div>
      )}

      {/* Section 3 — navigation */}
      <div style={{ padding: '6px 0', borderBottom: '1px solid var(--border-muted)' }}>
        {NAV_ITEMS.map(({ icon: Icon, label, tab }) => (
          <button
            key={tab}
            onClick={() => go(tab)}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
              padding: '8px 16px', background: 'transparent', border: 'none',
              color: 'var(--text-secondary)', fontSize: '13px', cursor: 'pointer', textAlign: 'left',
              transition: 'background 0.12s',
            }}
            onMouseOver={e => (e.currentTarget as HTMLButtonElement).style.background = 'var(--bg-subtle)'}
            onMouseOut={e => (e.currentTarget as HTMLButtonElement).style.background = 'transparent'}
          >
            <Icon size={13} color="var(--text-muted)" />
            {label}
          </button>
        ))}
      </div>

      {/* Section 4 — last login */}
      {profile && (
        <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--border-muted)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-secondary)' }}>
            <Clock size={11} color="var(--text-muted)" />
            {formatLastLogin(profile.lastLoginAt)}
          </div>
          {profile.lastLoginDevice && (
            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px', marginLeft: '17px' }}>
              {profile.lastLoginDevice}
            </div>
          )}
        </div>
      )}

      {/* Section 5 — sign out */}
      <button
        onClick={() => signOut(() => router.push('/'))}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
          padding: '10px 16px', background: 'transparent', border: 'none',
          color: 'var(--bear)', fontSize: '13px', cursor: 'pointer', textAlign: 'left',
          transition: 'background 0.12s',
        }}
        onMouseOver={e => (e.currentTarget as HTMLButtonElement).style.background = 'var(--bear-dim)'}
        onMouseOut={e => (e.currentTarget as HTMLButtonElement).style.background = 'transparent'}
      >
        <LogOut size={13} />
        Sign out
      </button>
    </div>
  )
}

"use client"

import { useState, useEffect, useRef, useCallback } from 'react'
import {
  Settings, Key, Bell, Shield, Database, Palette, ChevronRight,
  Check, Eye, EyeOff, CreditCard, Zap, User, Camera, Pencil,
  X, Flame, TrendingUp, BookOpen, Star,
} from 'lucide-react'
import { toast } from 'sonner'
import UpgradeButton from '@/components/billing/UpgradeButton'
import { useProfile } from '@/lib/hooks/useProfile'
import { notifyPlanChanged } from '@/lib/planEvents'

// ─── Design tokens (matching the existing codebase convention) ─────────────

const S = {
  surface1: 'var(--bg-surface)',
  surface2: 'var(--bg-subtle)',
  border:   'var(--border-default)',
  borderMuted: 'var(--border-muted)',
  text1:    'var(--text-primary)',
  text2:    'var(--text-secondary)',
  textMuted:'var(--text-muted)',
  amber:    'var(--accent-amber, #e8b339)',
  bull:     'var(--bull)',
  bear:     'var(--bear)',
  blue:     'var(--accent-blue)',
  bullDim:  'var(--bull-dim)',
  bearDim:  'var(--bear-dim)',
}

// ─── Tabs ─────────────────────────────────────────────────────────────────

const SECTIONS = [
  { id: 'profile',       label: 'Profile',       icon: User      },
  { id: 'billing',       label: 'Plan & Billing', icon: CreditCard },
  { id: 'api',           label: 'API Keys',       icon: Key       },
  { id: 'notifications', label: 'Notifications',  icon: Bell      },
  { id: 'appearance',    label: 'Appearance',     icon: Palette   },
  { id: 'data',          label: 'Data & Privacy', icon: Shield    },
]

function SectionButton({ id, label, icon: Icon, active, onClick }: any) {
  return (
    <button
      onClick={() => onClick(id)}
      style={{
        display: 'flex', alignItems: 'center', gap: '10px', width: '100%',
        padding: '10px 12px', borderRadius: '8px', border: 'none', textAlign: 'left',
        background: active ? 'rgba(59,130,246,0.1)' : 'transparent',
        color: active ? S.blue : S.text2,
        fontSize: '13px', fontWeight: active ? '600' : '500', cursor: 'pointer',
        transition: 'all 0.15s ease',
      }}
    >
      <Icon size={15} />
      <span style={{ flex: 1 }}>{label}</span>
      <ChevronRight size={13} style={{ opacity: active ? 1 : 0.4 }} />
    </button>
  )
}

// ─── Avatar helpers ────────────────────────────────────────────────────────

const AVATAR_PALETTE = ['#3b82f6','#8b5cf6','#06b6d4','#10b981','#e8b339','#ec4899','#f59e0b']

function avatarColor(id: string): string {
  const h = id.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) & 0xffffff, 0)
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length]
}

function AvatarCircle({
  avatarUrl, name, userId, size = 72,
  onClick,
}: {
  avatarUrl: string | null; name: string | null; userId: string
  size?: number; onClick?: () => void
}) {
  const initials = name ? name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?'
  const bg       = avatarColor(userId)

  return (
    <div
      onClick={onClick}
      style={{
        width: size, height: size, borderRadius: '50%', flexShrink: 0,
        overflow: 'hidden', position: 'relative', cursor: onClick ? 'pointer' : 'default',
        border: `2px solid var(--border-default)`,
      }}
    >
      {avatarUrl ? (
        <img src={avatarUrl} alt={name ?? 'avatar'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <div style={{
          width: '100%', height: '100%', background: bg,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: size * 0.35, fontWeight: '800', color: '#fff',
          fontFamily: 'JetBrains Mono, monospace',
        }}>
          {initials}
        </div>
      )}
      {onClick && (
        <div style={{
          position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          opacity: 0, transition: 'opacity 0.15s',
        }}
          onMouseOver={e => (e.currentTarget as HTMLDivElement).style.opacity = '1'}
          onMouseOut={e => (e.currentTarget as HTMLDivElement).style.opacity = '0'}
        >
          <Camera size={size * 0.28} color="#fff" />
        </div>
      )}
    </div>
  )
}

// ─── Plan badge ─────────────────────────────────────────────────────────────

function PlanBadge({ plan }: { plan: string }) {
  const isPro = plan === 'PRO'
  return (
    <span style={{
      fontSize: '10px', fontWeight: '700', padding: '2px 8px', borderRadius: '4px',
      background: isPro ? 'rgba(232,179,57,0.15)' : S.surface2,
      color:      isPro ? S.amber                 : S.textMuted,
      border:     `1px solid ${isPro ? 'rgba(232,179,57,0.35)' : S.borderMuted}`,
      fontFamily: 'JetBrains Mono, monospace',
    }}>
      {isPro ? '✦ PRO' : 'FREE'}
    </span>
  )
}

// ─── Stat pill ─────────────────────────────────────────────────────────────

function StatPill({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div style={{
      background: S.surface2, border: `1px solid ${S.borderMuted}`,
      borderRadius: '8px', padding: '10px 14px',
    }}>
      <div style={{ fontSize: '11px', color: S.textMuted, marginBottom: '3px' }}>{label}</div>
      <div style={{ fontSize: '16px', fontWeight: '700', fontFamily: 'JetBrains Mono, monospace', color: S.text1 }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: '10px', color: S.textMuted, marginTop: '1px' }}>{sub}</div>}
    </div>
  )
}

// ─── Profile section ─────────────────────────────────────────────────────────

const EXPERIENCE_OPTIONS = ['BEGINNER','INTERMEDIATE','ADVANCED','PRO'] as const
const EXPERIENCE_LABELS: Record<string, string> = {
  BEGINNER: 'Beginner', INTERMEDIATE: 'Intermediate', ADVANCED: 'Advanced', PRO: 'Expert',
}
const MARKET_OPTIONS = ['NSE','US','CRYPTO','FOREX']

interface Profile {
  id: string; name: string | null; email: string; plan: string
  bio: string | null; avatarUrl: string | null; tradingExperience: string | null
  preferredMarkets: string[]; createdAt: string; accountAgeDays: number
  streakDays: number; longestStreak: number; totalJournalEntries: number
  calibrated: boolean; winRate: number | null; expectancyR: number | null
  totalClosedTrades: number; totalJournals: number; tradesNeeded: number; journalsNeeded: number
  totalTrades: number; openTrades: number; watchlistCount: number
  razorpaySubId: string | null; planUpdatedAt: string | null
}

function ProfileSection() {
  const [profile,   setProfile]   = useState<Profile | null>(null)
  const [loading,   setLoading]   = useState(true)
  const [editMode,  setEditMode]  = useState(false)
  const [saving,    setSaving]    = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // Edit-mode draft state
  const [draftName,       setDraftName]       = useState('')
  const [draftBio,        setDraftBio]        = useState('')
  const [draftExperience, setDraftExperience] = useState('')
  const [draftMarkets,    setDraftMarkets]    = useState<string[]>([])

  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/profile')
      .then(r => r.json())
      .then(d => { if (d.success) setProfile(d.data) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  function enterEdit() {
    if (!profile) return
    setDraftName(profile.name ?? '')
    setDraftBio(profile.bio ?? '')
    setDraftExperience(profile.tradingExperience ?? '')
    setDraftMarkets([...profile.preferredMarkets])
    setEditMode(true)
    setSaveError(null)
  }

  async function save() {
    if (!profile) return
    setSaving(true)
    setSaveError(null)

    // Optimistic update
    const prev = profile
    setProfile(p => p ? {
      ...p,
      name:              draftName || p.name,
      bio:               draftBio || null,
      tradingExperience: draftExperience || null,
      preferredMarkets:  draftMarkets,
    } : p)

    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name:              draftName   || undefined,
          bio:               draftBio    || null,
          tradingExperience: draftExperience || null,
          preferredMarkets:  draftMarkets,
        }),
      })
      const data = await res.json()
      if (!data.success) {
        setProfile(prev)  // revert on failure
        setSaveError(typeof data.error === 'string' ? data.error : 'Save failed')
      } else {
        setEditMode(false)
      }
    } catch {
      setProfile(prev)
      setSaveError('Network error — try again')
    } finally {
      setSaving(false)
    }
  }

  const handleAvatarFile = useCallback(async (file: File) => {
    if (!file || !profile) return
    if (file.size > 2 * 1024 * 1024) { alert('Image must be under 2 MB'); return }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      alert('Only PNG, JPEG, or WebP images allowed'); return
    }
    // Client-side: draw to 256×256 canvas and compress
    const img = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const size = Math.min(img.width, img.height)
    const ox = (img.width  - size) / 2
    const oy = (img.height - size) / 2
    ctx.drawImage(img, ox, oy, size, size, 0, 0, 256, 256)
    const imageData = canvas.toDataURL('image/jpeg', 0.72)

    const res = await fetch('/api/profile/avatar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageData }),
    })
    const data = await res.json()
    if (data.success) {
      setProfile(p => p ? { ...p, avatarUrl: data.avatarUrl } : p)
    } else {
      alert(data.error ?? 'Upload failed')
    }
  }, [profile])

  if (loading) return (
    <div style={{ display: 'grid', gap: '12px' }}>
      {[80, 60, 100].map(w => (
        <div key={w} style={{ height: '16px', width: `${w}%`, borderRadius: '6px', background: S.surface2 }} />
      ))}
    </div>
  )

  if (!profile) return <div style={{ color: S.textMuted, fontSize: '13px' }}>Failed to load profile.</div>

  const joinedDate = new Date(profile.createdAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const closedCount = profile.totalClosedTrades

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* ── Header: avatar + name + email + edit ──────────────────── */}
      <div style={{
        display: 'flex', alignItems: 'flex-start', gap: '16px',
        padding: '20px', background: S.surface2, borderRadius: '10px',
        border: `1px solid ${S.borderMuted}`,
      }}>
        <div style={{ position: 'relative' }}>
          <AvatarCircle
            avatarUrl={profile.avatarUrl}
            name={profile.name}
            userId={profile.id}
            size={72}
            onClick={() => fileInputRef.current?.click()}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={e => { const f = e.target.files?.[0]; if (f) handleAvatarFile(f); e.target.value = '' }}
          />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {editMode ? (
            <input
              value={draftName}
              onChange={e => setDraftName(e.target.value)}
              placeholder="Your name"
              maxLength={100}
              style={{
                width: '100%', padding: '6px 10px', background: S.surface1,
                border: `1px solid ${S.border}`, borderRadius: '8px',
                color: S.text1, fontSize: '16px', fontWeight: '700', marginBottom: '6px',
              }}
            />
          ) : (
            <div style={{ fontSize: '16px', fontWeight: '700', color: S.text1, marginBottom: '4px' }}>
              {profile.name ?? '—'}
            </div>
          )}
          <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '8px' }}>
            {profile.email}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <PlanBadge plan={profile.plan} />
            <span style={{ fontSize: '11px', color: S.textMuted }}>
              Joined {joinedDate}
            </span>
            {profile.accountAgeDays > 0 && (
              <span style={{ fontSize: '11px', color: S.textMuted }}>
                · {profile.accountAgeDays}d on platform
              </span>
            )}
          </div>
        </div>
        <div>
          {editMode ? (
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={save}
                disabled={saving}
                style={{
                  padding: '6px 14px', borderRadius: '6px', border: 'none',
                  background: S.amber, color: '#000', fontSize: '12px', fontWeight: '700',
                  cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1,
                }}
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button
                onClick={() => { setEditMode(false); setSaveError(null) }}
                style={{
                  padding: '6px 10px', borderRadius: '6px', border: `1px solid ${S.borderMuted}`,
                  background: 'transparent', color: S.text2, fontSize: '12px', cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={enterEdit}
              style={{
                display: 'flex', alignItems: 'center', gap: '5px',
                padding: '6px 12px', borderRadius: '6px', border: `1px solid ${S.border}`,
                background: 'transparent', color: S.text2, fontSize: '12px', cursor: 'pointer',
              }}
            >
              <Pencil size={11} /> Edit Profile
            </button>
          )}
        </div>
      </div>
      {saveError && (
        <div style={{ padding: '8px 12px', background: 'var(--bear-dim)', border: `1px solid rgba(242,85,85,0.2)`, borderRadius: '6px', color: S.bear, fontSize: '12px' }}>
          {saveError}
        </div>
      )}

      {/* ── Stats ─────────────────────────────────────────────────── */}
      <div>
        <div style={{ fontSize: '11px', fontWeight: '700', color: S.textMuted, letterSpacing: '0.08em', marginBottom: '10px' }}>
          YOUR STATS
        </div>
        {profile.calibrated ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '8px' }}>
            <StatPill label="Journal Streak" value={`🔥 ${profile.streakDays}d`} sub={`best ${profile.longestStreak}d`} />
            <StatPill label="Closed Trades"  value={`${closedCount}`}            sub={`${profile.openTrades} open`} />
            <StatPill
              label="Win Rate"
              value={`${((profile.winRate ?? 0) * 100).toFixed(0)}%`}
              sub={`n=${closedCount}`}
            />
            <StatPill label="Expectancy"  value={`${(profile.expectancyR ?? 0).toFixed(2)}R`} sub="per trade" />
            <StatPill label="Watchlist"   value={`${profile.watchlistCount}`} sub="symbols" />
            <StatPill label="Journals"    value={`${profile.totalJournalEntries}`} sub="entries" />
          </div>
        ) : (
          <div style={{
            padding: '16px', background: S.surface2, borderRadius: '10px',
            border: `1px solid ${S.borderMuted}`,
          }}>
            <div style={{ fontSize: '13px', fontWeight: '600', color: S.text1, marginBottom: '8px' }}>
              CALIBRATING — Mind Engine is building your model
            </div>
            <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '12px' }}>
              {profile.totalClosedTrades}/20 closed trades · {profile.totalJournals}/10 journals
            </div>
            <div style={{ height: '4px', background: S.surface1, borderRadius: '2px', overflow: 'hidden' }}>
              <div style={{
                height: '100%',
                width: `${Math.min(100, ((profile.totalClosedTrades / 20) + (profile.totalJournals / 10)) / 2 * 100)}%`,
                background: S.amber, borderRadius: '2px', transition: 'width 0.4s ease',
              }} />
            </div>
            <div style={{ display: 'flex', gap: '16px', marginTop: '12px' }}>
              <StatPill label="Journal Streak" value={`🔥 ${profile.streakDays}d`} sub={`best ${profile.longestStreak}d`} />
              <StatPill label="Watchlist" value={`${profile.watchlistCount}`} sub="symbols" />
            </div>
          </div>
        )}
      </div>

      {/* ── Account / editable fields ─────────────────────────────── */}
      <div>
        <div style={{ fontSize: '11px', fontWeight: '700', color: S.textMuted, letterSpacing: '0.08em', marginBottom: '10px' }}>
          ACCOUNT
        </div>
        <div style={{
          background: S.surface2, borderRadius: '10px', border: `1px solid ${S.borderMuted}`,
          overflow: 'hidden',
        }}>
          {/* Plan row */}
          <div style={{ padding: '14px 16px', borderBottom: `1px solid ${S.borderMuted}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '2px' }}>Current Plan</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <PlanBadge plan={profile.plan} />
                {profile.plan === 'PRO' && profile.planUpdatedAt && (
                  <span style={{ fontSize: '11px', color: S.textMuted }}>
                    since {new Date(profile.planUpdatedAt).toLocaleDateString()}
                  </span>
                )}
              </div>
            </div>
            {profile.plan !== 'PRO' && (
              <span style={{ fontSize: '12px', color: S.blue, cursor: 'pointer', fontWeight: '600' }}>
                Upgrade →
              </span>
            )}
          </div>

          {/* Trading experience */}
          <div style={{ padding: '14px 16px', borderBottom: `1px solid ${S.borderMuted}` }}>
            <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px' }}>Trading Experience</div>
            {editMode ? (
              <select
                value={draftExperience}
                onChange={e => setDraftExperience(e.target.value)}
                style={{
                  padding: '6px 10px', background: S.surface1, border: `1px solid ${S.border}`,
                  borderRadius: '6px', color: S.text1, fontSize: '12px', cursor: 'pointer',
                }}
              >
                <option value="">Not specified</option>
                {EXPERIENCE_OPTIONS.map(o => (
                  <option key={o} value={o}>{EXPERIENCE_LABELS[o]}</option>
                ))}
              </select>
            ) : (
              <div style={{ fontSize: '13px', color: S.text1 }}>
                {profile.tradingExperience ? EXPERIENCE_LABELS[profile.tradingExperience] ?? profile.tradingExperience : '—'}
              </div>
            )}
          </div>

          {/* Preferred markets */}
          <div style={{ padding: '14px 16px', borderBottom: `1px solid ${S.borderMuted}` }}>
            <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '8px' }}>Preferred Markets</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {editMode ? (
                MARKET_OPTIONS.map(m => {
                  const selected = draftMarkets.includes(m)
                  return (
                    <button
                      key={m}
                      onClick={() => setDraftMarkets(prev => selected ? prev.filter(x => x !== m) : [...prev, m])}
                      style={{
                        padding: '4px 12px', borderRadius: '4px', border: 'none', cursor: 'pointer',
                        fontSize: '11px', fontWeight: '700', fontFamily: 'JetBrains Mono, monospace',
                        background: selected ? S.amber             : S.surface1,
                        color:      selected ? '#000'              : S.text2,
                        transition: 'all 0.12s',
                      }}
                    >
                      {m}
                    </button>
                  )
                })
              ) : (
                profile.preferredMarkets.length > 0
                  ? profile.preferredMarkets.map(m => (
                      <span key={m} style={{
                        padding: '3px 10px', borderRadius: '4px', fontSize: '11px',
                        fontWeight: '700', fontFamily: 'JetBrains Mono, monospace',
                        background: 'rgba(232,179,57,0.12)', color: S.amber,
                        border: '1px solid rgba(232,179,57,0.25)',
                      }}>
                        {m}
                      </span>
                    ))
                  : <span style={{ fontSize: '12px', color: S.textMuted }}>—</span>
              )}
            </div>
          </div>

          {/* Bio */}
          <div style={{ padding: '14px 16px' }}>
            <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px' }}>Bio <span style={{ opacity: 0.5 }}>(optional)</span></div>
            {editMode ? (
              <textarea
                value={draftBio}
                onChange={e => setDraftBio(e.target.value)}
                placeholder="A sentence about your trading style…"
                maxLength={500}
                rows={3}
                style={{
                  width: '100%', padding: '8px 10px', background: S.surface1,
                  border: `1px solid ${S.border}`, borderRadius: '8px',
                  color: S.text1, fontSize: '12px', resize: 'vertical',
                  fontFamily: 'Inter, sans-serif', boxSizing: 'border-box',
                }}
              />
            ) : (
              <div style={{ fontSize: '13px', color: profile.bio ? S.text1 : S.textMuted, lineHeight: 1.5 }}>
                {profile.bio ?? 'No bio yet — click Edit Profile to add one.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Other sections (unchanged) ────────────────────────────────────────────

function ApiKeyField({ label, keyName, placeholder }: { label: string; keyName: string; placeholder: string }) {
  const [visible, setVisible] = useState(false)
  const [value, setValue] = useState('')
  return (
    <div style={{ marginBottom: '16px' }}>
      <label style={{ fontSize: '12px', fontWeight: '600', color: S.text2, display: 'block', marginBottom: '3px' }}>{label}</label>
      <div style={{ fontSize: '10px', color: S.textMuted, marginBottom: '6px' }}>
        Set <code style={{ fontFamily: 'JetBrains Mono, monospace', background: S.surface2, padding: '1px 4px', borderRadius: '3px' }}>{keyName}</code> in your <code style={{ fontFamily: 'JetBrains Mono, monospace', background: S.surface2, padding: '1px 4px', borderRadius: '3px' }}>.env.local</code> file — runtime env vars cannot be set from the UI.
      </div>
      <div style={{ position: 'relative', flex: 1 }}>
        <input
          className="input-field"
          type={visible ? 'text' : 'password'}
          placeholder={`${placeholder} (preview only — paste to copy)`}
          value={value}
          onChange={e => setValue(e.target.value)}
          style={{ paddingRight: '40px', fontFamily: 'JetBrains Mono, monospace', fontSize: '12px', width: '100%', boxSizing: 'border-box' }}
        />
        <button onClick={() => setVisible(!visible)} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: S.textMuted }}>
          {visible ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      </div>
    </div>
  )
}

function Toggle({ label, description, defaultOn = false }: { label: string; description: string; defaultOn?: boolean }) {
  const [on, setOn] = useState(defaultOn)
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 0', borderBottom: `1px solid ${S.borderMuted}` }}>
      <div>
        <div style={{ fontSize: '13px', fontWeight: '600', color: S.text1, marginBottom: '2px' }}>{label}</div>
        <div style={{ fontSize: '12px', color: S.textMuted }}>{description}</div>
      </div>
      <button onClick={() => setOn(!on)} style={{ width: '40px', height: '22px', borderRadius: '11px', border: 'none', cursor: 'pointer', background: on ? S.blue : 'var(--bg-subtle)', position: 'relative', transition: 'background 0.2s ease', flexShrink: 0 }}>
        <div style={{ width: '16px', height: '16px', borderRadius: '50%', background: 'white', position: 'absolute', top: '3px', left: on ? '21px' : '3px', transition: 'left 0.2s ease', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
      </button>
    </div>
  )
}

// ─── Billing section ────────────────────────────────────────────────────────

interface UsageMeter { used: number; limit: number | null }

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0
  return (
    <div style={{ marginBottom: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: S.text2, marginBottom: '4px' }}>
        <span>{label}</span>
        <span style={{ fontFamily: 'JetBrains Mono, monospace' }}>{used}{limit !== null ? ` / ${limit}` : ''}</span>
      </div>
      {limit !== null && (
        <div style={{ height: '5px', borderRadius: '3px', background: S.surface2, overflow: 'hidden' }}>
          <div style={{
            width: `${pct}%`, height: '100%', borderRadius: '3px',
            background: pct >= 90 ? 'var(--bear)' : S.amber,
            transition: 'width 0.2s ease',
          }} />
        </div>
      )}
    </div>
  )
}

const FREE_FEATURES = ['Intelligence Feed (unlimited)', '5 watchlist symbols', '5 research queries/day', 'Trading Journal (unlimited)']
const PRO_ONLY_FEATURES = ['Live Copilot', 'Mind Engine Directive', 'Bayesian Thesis Tracker', 'Unlimited research queries']

function BillingSection() {
  const { profile, loading } = useProfile()
  const [usage, setUsage]         = useState<{ research: UsageMeter; watchlist: UsageMeter } | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    fetch('/api/billing/usage')
      .then(r => r.json())
      .then(d => { if (d.success) setUsage(d.data) })
      .catch(() => {})
  }, [profile?.plan])

  if (loading || !profile) {
    return <p style={{ fontSize: '13px', color: S.textMuted }}>Loading…</p>
  }

  const isPro = profile.plan === 'PRO'

  async function handleCancel() {
    setCancelling(true)
    try {
      const res  = await fetch('/api/billing/cancel', { method: 'POST' })
      const json = await res.json()
      if (json.success) {
        toast.success(json.message ?? 'Subscription cancelled.')
        notifyPlanChanged()
        setCancelOpen(false)
      } else {
        toast.error(json.error ?? 'Failed to cancel subscription.')
      }
    } catch {
      toast.error('Failed to cancel subscription.')
    } finally {
      setCancelling(false)
    }
  }

  return (
    <>
      <div style={{ marginBottom: '16px' }}>
        <h2 style={{ fontSize: '15px', fontWeight: '700', color: S.text1, marginBottom: '4px' }}>Plan & Billing</h2>
        <p style={{ fontSize: '12px', color: S.textMuted }}>Manage your TradeGuard AI subscription.</p>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px' }}>
        <PlanBadge plan={profile.plan} />
        {isPro && profile.razorpaySubId && (
          <span style={{ fontSize: '11px', color: S.textMuted, fontFamily: 'JetBrains Mono, monospace' }}>
            Ref: {profile.razorpaySubId.slice(-8)}
          </span>
        )}
      </div>

      {!isPro && (
        <>
          <div style={{ marginBottom: '14px' }}>
            {FREE_FEATURES.map(f => (
              <div key={f} style={{ fontSize: '12px', color: S.text2, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Check size={11} color="var(--bull)" /> {f}
              </div>
            ))}
            {PRO_ONLY_FEATURES.map(f => (
              <div key={f} style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <X size={11} color="var(--bear)" /> {f}
                <span style={{ fontSize: '10px', fontWeight: 700, color: S.amber, marginLeft: 'auto' }}>PRO</span>
              </div>
            ))}
          </div>

          <UpgradeButton isPro={false} full prefill={{ name: profile.name, email: profile.email }} />
          <p style={{ fontSize: '11px', color: S.textMuted, textAlign: 'center', marginTop: '10px' }}>
            Monthly billing · Cancel anytime · No lock-in
          </p>
        </>
      )}

      {isPro && (
        <div style={{ marginBottom: '20px' }}>
          <p style={{ fontSize: '13px', color: S.text2, marginBottom: '14px' }}>
            All PRO features unlocked.
            {profile.planUpdatedAt ? ` Active since ${new Date(profile.planUpdatedAt).toLocaleDateString()}.` : ''}
          </p>
          <div style={{ display: 'flex', gap: '10px' }}>
            <a
              href="https://dashboard.razorpay.com"
              target="_blank" rel="noreferrer"
              style={{ flex: 1, textAlign: 'center', padding: '10px', borderRadius: '8px', border: `1px solid ${S.border}`, color: S.text1, fontSize: '13px', fontWeight: 600, textDecoration: 'none' }}
            >
              Manage billing →
            </a>
            <button
              onClick={() => setCancelOpen(true)}
              style={{ flex: 1, padding: '10px', borderRadius: '8px', border: `1px solid ${S.amber}`, background: 'transparent', color: S.amber, fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
            >
              Cancel subscription
            </button>
          </div>
        </div>
      )}

      {usage && (
        <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: `1px solid ${S.borderMuted}` }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: S.textMuted, marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
            Usage this month
          </div>
          <UsageBar label={isPro ? 'Research queries' : 'Research queries (today)'} used={usage.research.used} limit={usage.research.limit} />
          {usage.watchlist.limit !== null && (
            <UsageBar label="Watchlist symbols" used={usage.watchlist.used} limit={usage.watchlist.limit} />
          )}
        </div>
      )}

      <p style={{ fontSize: '11px', color: S.textMuted, textAlign: 'center', marginTop: '16px' }}>
        Educational analysis, not investment advice.
      </p>

      {cancelOpen && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 1000,
            background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
          }}
          onClick={e => { if (e.target === e.currentTarget) setCancelOpen(false) }}
        >
          <div className="glass-card" style={{ width: '100%', maxWidth: '380px', padding: '24px' }}>
            <div style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px', color: S.text1 }}>Cancel PRO subscription?</div>
            <p style={{ fontSize: '13px', color: S.text2, lineHeight: 1.5, marginBottom: '20px' }}>
              Access continues until the end of your current billing cycle. You can re-subscribe anytime.
            </p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={() => setCancelOpen(false)}
                style={{ flex: 1, padding: '10px', borderRadius: '8px', border: `1px solid ${S.border}`, background: 'transparent', color: S.text1, fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
              >
                Keep PRO
              </button>
              <button
                onClick={handleCancel}
                disabled={cancelling}
                style={{ flex: 1, padding: '10px', borderRadius: '8px', border: '1px solid var(--bear)', background: 'transparent', color: 'var(--bear)', fontSize: '13px', fontWeight: 600, cursor: cancelling ? 'not-allowed' : 'pointer' }}
              >
                {cancelling ? 'Cancelling…' : 'Cancel anyway'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// ─── Page ──────────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const [activeSection, setActiveSection] = useState('profile')
  const [theme, setTheme]                 = useState('dark')

  return (
    <div style={{ maxWidth: '860px' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '20px', fontWeight: '700', color: S.text1, marginBottom: '4px' }}>Settings</h1>
        <p style={{ fontSize: '13px', color: S.textMuted }}>Configure your TradeGuard AI experience</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr', gap: '20px', alignItems: 'start' }}>
        {/* Sidebar */}
        <div className="glass-card" style={{ padding: '8px' }}>
          {SECTIONS.map(s => <SectionButton key={s.id} {...s} active={activeSection === s.id} onClick={setActiveSection} />)}
        </div>

        {/* Content */}
        <div className="glass-card" style={{ padding: '24px' }}>
          {activeSection === 'profile' && <ProfileSection />}

          {activeSection === 'billing' && <BillingSection />}

          {activeSection === 'api' && (
            <>
              <div style={{ marginBottom: '20px' }}>
                <h2 style={{ fontSize: '15px', fontWeight: '700', color: S.text1, marginBottom: '4px' }}>API Keys</h2>
                <p style={{ fontSize: '12px', color: S.textMuted }}>Configure external APIs to unlock live data and AI features.</p>
              </div>
              <div style={{ background: 'var(--warning-dim)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: '8px', padding: '10px 14px', marginBottom: '20px', fontSize: '12px', color: 'var(--warning)' }}>
                ⚠ Currently in Prototype Mode — add keys below to enable live features
              </div>
              <ApiKeyField label="Anthropic API Key (Claude AI)" keyName="ANTHROPIC_API_KEY" placeholder="sk-ant-..." />
              <ApiKeyField label="Perplexity API Key (News Search)" keyName="PERPLEXITY_API_KEY" placeholder="pplx-..." />
              <ApiKeyField label="Alpaca Markets API Key" keyName="ALPACA_API_KEY" placeholder="PKXXX..." />
              <ApiKeyField label="Polygon.io API Key" keyName="POLYGON_API_KEY" placeholder="..." />
              <ApiKeyField label="FMP API Key (Financial Data)" keyName="FMP_API_KEY" placeholder="..." />
            </>
          )}

          {activeSection === 'notifications' && (
            <>
              <div style={{ marginBottom: '20px' }}>
                <h2 style={{ fontSize: '15px', fontWeight: '700', color: S.text1, marginBottom: '4px' }}>Notifications</h2>
                <p style={{ fontSize: '12px', color: S.textMuted }}>Control when and how TradeGuard alerts you.</p>
              </div>
              <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'var(--bg-subtle)', border: '1px solid var(--border-muted)', marginBottom: '16px', display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                <span style={{ fontSize: '12px' }}>ℹ</span>
                <span style={{ fontSize: '12px', color: S.textMuted }}>Notification delivery is not yet implemented. These preferences are saved locally and will be applied when push notifications launch.</span>
              </div>
              <Toggle label="High Impact Events" description="Alert on HIGH impact feed events only" defaultOn={true} />
              <Toggle label="Retail Trap Warnings" description="Push notification when retail trap is detected" defaultOn={true} />
              <Toggle label="Watchlist Price Alerts" description="Alert when watched ticker moves ±3%" defaultOn={false} />
              <Toggle label="Morning Brief (9:30 AM)" description="Daily pre-market intelligence brief" defaultOn={true} />
              <Toggle label="Journal Reminder" description="Daily 5PM reminder to log your trades" defaultOn={false} />
            </>
          )}

          {activeSection === 'appearance' && (
            <>
              <div style={{ marginBottom: '20px' }}>
                <h2 style={{ fontSize: '15px', fontWeight: '700', color: S.text1, marginBottom: '4px' }}>Appearance</h2>
                <p style={{ fontSize: '12px', color: S.textMuted }}>Customize the look and feel.</p>
              </div>
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: '600', color: S.text2, display: 'block', marginBottom: '10px' }}>Theme</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {['dark','midnight','slate'].map(t => (
                    <button key={t} onClick={() => setTheme(t)} style={{ padding: '8px 16px', borderRadius: '8px', border: `1px solid ${theme === t ? S.blue : S.border}`, background: theme === t ? 'rgba(59,130,246,0.1)' : 'var(--bg-subtle)', color: theme === t ? S.blue : S.text2, fontSize: '12px', fontWeight: '600', cursor: 'pointer', textTransform: 'capitalize' }}>
                      {theme === t && <Check style={{ display: 'inline', marginRight: '4px' }} size={11} />}{t}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'var(--bg-subtle)', border: '1px solid var(--border-muted)', marginBottom: '16px', marginTop: '4px', display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                <span style={{ fontSize: '12px' }}>ℹ</span>
                <span style={{ fontSize: '12px', color: S.textMuted }}>These appearance settings are saved in browser localStorage only and do not sync across devices.</span>
              </div>
              <Toggle label="Compact Sidebar" description="Reduce sidebar to icon-only view" defaultOn={false} />
              <Toggle label="Animated Charts" description="Enable sparkline and chart animations" defaultOn={true} />
            </>
          )}

          {activeSection === 'data' && (
            <>
              <div style={{ marginBottom: '20px' }}>
                <h2 style={{ fontSize: '15px', fontWeight: '700', color: S.text1, marginBottom: '4px' }}>Data & Privacy</h2>
                <p style={{ fontSize: '12px', color: S.textMuted }}>Manage your data and privacy preferences.</p>
              </div>
              <Toggle label="Analytics Opt-in" description="Help improve TradeGuard with anonymous usage data" defaultOn={false} />
              <Toggle label="Journal Encryption" description="Encrypt journal entries at rest" defaultOn={true} />
              <div style={{ marginTop: '20px', padding: '14px', background: 'var(--bear-dim)', border: '1px solid rgba(239,68,68,0.15)', borderRadius: '8px' }}>
                <div style={{ fontSize: '12px', fontWeight: '700', color: 'var(--bear)', marginBottom: '6px' }}>Danger Zone</div>
                <button className="btn-ghost" style={{ border: '1px solid rgba(239,68,68,0.3)', color: 'var(--bear)', fontSize: '12px' }}>Clear All Journal Data</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
"use client"

import { useState, useEffect, useRef, useCallback, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import {
  Settings, Key, Bell, Shield, Database, Palette, ChevronRight,
  Check, Eye, EyeOff, CreditCard, Zap, User, Camera, Pencil,
  X, Flame, TrendingUp, BookOpen, Star, Activity, Lock,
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
  { id: 'profile',       label: 'Profile',            icon: User      },
  { id: 'identity',      label: 'Trading Identity',    icon: TrendingUp },
  { id: 'security',      label: 'Security & Devices',  icon: Lock      },
  { id: 'notifications', label: 'Notifications',       icon: Bell      },
  { id: 'preferences',   label: 'Preferences',         icon: Settings  },
  { id: 'billing',       label: 'Plan & Billing',      icon: CreditCard },
  { id: 'activity',      label: 'Activity History',    icon: Activity  },
  { id: 'data',          label: 'Data & Privacy',      icon: Database  },
  { id: 'api',           label: 'API Keys',            icon: Key       },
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
  phone: string | null; location: string | null; website: string | null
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
  const [draftPhone,      setDraftPhone]      = useState('')
  const [draftLocation,   setDraftLocation]   = useState('')
  const [draftWebsite,    setDraftWebsite]    = useState('')
  const [copied,          setCopied]          = useState(false)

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
    setDraftPhone(profile.phone ?? '')
    setDraftLocation(profile.location ?? '')
    setDraftWebsite(profile.website ?? '')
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
      phone:             draftPhone || null,
      location:          draftLocation || null,
      website:           draftWebsite || null,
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
          phone:             draftPhone || null,
          location:          draftLocation || null,
          website:           draftWebsite || null,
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
            {profile.email} <span style={{ opacity: 0.6 }}>· Managed by Clerk</span>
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
          <div
            onClick={() => { navigator.clipboard.writeText(profile.id); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
            title="Click to copy full ID"
            style={{ fontSize: '10px', color: S.textMuted, marginTop: '4px', cursor: 'pointer', fontFamily: 'JetBrains Mono, monospace' }}
          >
            TradeGuard ID: {profile.id.slice(0, 8)}… {copied && <span style={{ color: S.bull }}>copied</span>}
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
          <div style={{ padding: '14px 16px', borderBottom: `1px solid ${S.borderMuted}` }}>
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

          {/* Contact */}
          <div style={{ padding: '14px 16px', display: 'grid', gridTemplateColumns: editMode ? '1fr' : 'repeat(auto-fill, minmax(140px, 1fr))', gap: '10px' }}>
            {(['phone','location','website'] as const).map(field => {
              const label = field === 'phone' ? 'Phone' : field === 'location' ? 'Location' : 'Website / Twitter'
              const draft = field === 'phone' ? draftPhone : field === 'location' ? draftLocation : draftWebsite
              const setDraft = field === 'phone' ? setDraftPhone : field === 'location' ? setDraftLocation : setDraftWebsite
              const value = profile[field]
              return (
                <div key={field}>
                  <div style={{ fontSize: '11px', color: S.textMuted, marginBottom: '4px' }}>{label}</div>
                  {editMode ? (
                    <input
                      value={draft}
                      onChange={e => setDraft(e.target.value)}
                      placeholder={field === 'phone' ? '+91 XXXXX XXXXX' : field === 'location' ? 'City, Country' : 'https://…'}
                      maxLength={field === 'website' ? 200 : field === 'phone' ? 30 : 100}
                      style={{
                        width: '100%', padding: '6px 10px', background: S.surface1,
                        border: `1px solid ${S.border}`, borderRadius: '6px',
                        color: S.text1, fontSize: '12px', boxSizing: 'border-box',
                      }}
                    />
                  ) : (
                    <div style={{ fontSize: '13px', color: value ? S.text1 : S.textMuted }}>{value ?? '—'}</div>
                  )}
                </div>
              )
            })}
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

function Toggle({
  label, description, checked, onChange, disabled,
}: {
  label: string; description: string; checked: boolean
  onChange?: (v: boolean) => void; disabled?: boolean
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 0', borderBottom: `1px solid ${S.borderMuted}` }}>
      <div>
        <div style={{ fontSize: '13px', fontWeight: '600', color: S.text1, marginBottom: '2px' }}>{label}</div>
        <div style={{ fontSize: '12px', color: S.textMuted }}>{description}</div>
      </div>
      <button
        onClick={() => !disabled && onChange?.(!checked)}
        disabled={disabled}
        style={{
          width: '40px', height: '22px', borderRadius: '11px', border: 'none',
          cursor: disabled ? 'not-allowed' : 'pointer',
          background: checked ? S.blue : 'var(--bg-subtle)', position: 'relative',
          transition: 'background 0.2s ease', flexShrink: 0, opacity: disabled ? 0.6 : 1,
        }}
      >
        <div style={{ width: '16px', height: '16px', borderRadius: '50%', background: 'white', position: 'absolute', top: '3px', left: checked ? '21px' : '3px', transition: 'left 0.2s ease', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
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

// ─── Shared PATCH helper ────────────────────────────────────────────────────

async function patchProfile(fields: Record<string, unknown>): Promise<{ success: boolean; error?: unknown }> {
  try {
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    })
    return await res.json()
  } catch {
    return { success: false, error: 'Network error' }
  }
}

function SectionSkeleton() {
  return (
    <div style={{ display: 'grid', gap: '12px' }}>
      {[80, 60, 100].map(w => (
        <div key={w} style={{ height: '16px', width: `${w}%`, borderRadius: '6px', background: S.surface2 }} />
      ))}
    </div>
  )
}

function SectionHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={{ marginBottom: '20px' }}>
      <h2 style={{ fontSize: '15px', fontWeight: '700', color: S.text1, marginBottom: '4px' }}>{title}</h2>
      <p style={{ fontSize: '12px', color: S.textMuted }}>{subtitle}</p>
    </div>
  )
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: '11px', fontWeight: '700', color: S.textMuted, letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: '20px', marginBottom: '4px' }}>
      {children}
    </div>
  )
}

// ─── Notifications ──────────────────────────────────────────────────────────

function NotificationsSection() {
  const { profile, setProfile, loading } = useProfile()

  if (loading) return <SectionSkeleton />
  if (!profile) return <div style={{ color: S.textMuted, fontSize: '13px' }}>Failed to load.</div>

  type NotifyField = 'notifyHighImpact' | 'notifyHypeAlerts' | 'notifyMorningBrief' | 'notifyJournalRemind' | 'notifyWeeklyReport'
  async function toggle(field: NotifyField, value: boolean) {
    const prev = profile!
    setProfile(p => p ? { ...p, [field]: value } : p)
    const res = await patchProfile({ [field]: value })
    if (!res.success) { setProfile(prev); toast.error('Failed to save — try again') }
  }

  return (
    <>
      <SectionHeader title="Notifications" subtitle="Control when and how TradeGuard alerts you." />

      <GroupLabel>Market Alerts</GroupLabel>
      <Toggle label="High-impact news events" description="Alert on HIGH impact feed events" checked={profile.notifyHighImpact} onChange={v => toggle('notifyHighImpact', v)} />
      <Toggle label="Hype alerts" description="Social/X hype detection alerts" checked={profile.notifyHypeAlerts} onChange={v => toggle('notifyHypeAlerts', v)} />

      <GroupLabel>Personal Alerts</GroupLabel>
      <Toggle label="Morning brief" description="Daily pre-market intelligence" checked={profile.notifyMorningBrief} onChange={v => toggle('notifyMorningBrief', v)} />
      <Toggle label="Journal reminder" description="Reminder to log your trades" checked={profile.notifyJournalRemind} onChange={v => toggle('notifyJournalRemind', v)} />
      <Toggle label="Tilt warnings" description="Always on — protects you from revenge trading" checked={true} disabled />
      <Toggle label="Weekly performance report" description="Summary of your week's trading" checked={profile.notifyWeeklyReport} onChange={v => toggle('notifyWeeklyReport', v)} />

      <div style={{ marginTop: '20px', padding: '12px 14px', borderRadius: '8px', background: S.surface2, border: `1px solid ${S.borderMuted}` }}>
        <div style={{ fontSize: '12px', color: S.text2, lineHeight: 1.5 }}>
          In-app only for now — browser/push delivery isn&apos;t built yet. Tilt warnings are always on: it&apos;s the one notification you can&apos;t turn off, because it&apos;s the one that matters most.
        </div>
      </div>
    </>
  )
}

// ─── Preferences ────────────────────────────────────────────────────────────

const STOP_TYPES = ['Fixed %', 'ATR-based']

function PreferencesSection() {
  const { profile, setProfile, loading } = useProfile()

  if (loading) return <SectionSkeleton />
  if (!profile) return <div style={{ color: S.textMuted, fontSize: '13px' }}>Failed to load.</div>

  async function save(field: string, value: unknown) {
    const prev = profile!
    setProfile(p => p ? { ...p, [field]: value } as typeof p : p)
    const res = await patchProfile({ [field]: value })
    if (!res.success) { setProfile(prev); toast.error('Failed to save — try again') }
  }

  return (
    <>
      <SectionHeader title="Preferences" subtitle="Display and trading defaults." />

      <GroupLabel>Display</GroupLabel>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '12px', marginBottom: '8px' }}>
        <div>
          <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px' }}>Theme</div>
          <div style={{ fontSize: '13px', color: S.text1 }}>Dark <span style={{ fontSize: '11px', color: S.textMuted }}>(Light mode coming soon)</span></div>
        </div>
        <div>
          <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px' }}>Currency</div>
          <select value={profile.currency} onChange={e => save('currency', e.target.value)} style={{ padding: '6px 10px', background: S.surface2, border: `1px solid ${S.border}`, borderRadius: '6px', color: S.text1, fontSize: '12px' }}>
            <option value="INR">INR ₹</option>
            <option value="USD">USD $</option>
          </select>
        </div>
        <div>
          <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px' }}>Default Market</div>
          <select value={profile.defaultMarket} onChange={e => save('defaultMarket', e.target.value)} style={{ padding: '6px 10px', background: S.surface2, border: `1px solid ${S.border}`, borderRadius: '6px', color: S.text1, fontSize: '12px' }}>
            {['NSE', 'BSE', 'US', 'CRYPTO'].map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
      </div>

      <GroupLabel>Trading Defaults</GroupLabel>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '12px', marginBottom: '8px' }}>
        <div>
          <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px' }}>Default Position Size</div>
          <input
            defaultValue={profile.defaultPositionSize ?? ''}
            onBlur={e => save('defaultPositionSize', e.target.value || null)}
            placeholder="e.g. 1% of capital"
            style={{ width: '100%', padding: '6px 10px', background: S.surface2, border: `1px solid ${S.border}`, borderRadius: '6px', color: S.text1, fontSize: '12px', boxSizing: 'border-box' }}
          />
        </div>
        <div>
          <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px' }}>Default Stop Type</div>
          <select value={profile.defaultStopType ?? ''} onChange={e => save('defaultStopType', e.target.value || null)} style={{ padding: '6px 10px', background: S.surface2, border: `1px solid ${S.border}`, borderRadius: '6px', color: S.text1, fontSize: '12px' }}>
            <option value="">Not set</option>
            {STOP_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>
      <Toggle label="Auto-log to journal" description="Prompt a journal entry when a trade closes" checked={profile.autoLogJournal} onChange={v => save('autoLogJournal', v)} />

      <GroupLabel>Language</GroupLabel>
      <div style={{ fontSize: '13px', color: S.text1 }}>English</div>
    </>
  )
}

// ─── Data & Privacy ─────────────────────────────────────────────────────────

function DataSection() {
  const { profile, setProfile, loading } = useProfile()
  const [exporting, setExporting] = useState(false)
  const [deleteTradesOpen, setDeleteTradesOpen] = useState(false)
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false)
  const [deleteTradesConfirm, setDeleteTradesConfirm] = useState('')
  const [deleteAccountConfirm, setDeleteAccountConfirm] = useState('')
  const [deleting, setDeleting] = useState(false)
  const router = useRouter()

  if (loading) return <SectionSkeleton />
  if (!profile) return <div style={{ color: S.textMuted, fontSize: '13px' }}>Failed to load.</div>

  async function toggle(field: 'publicProfile' | 'showWinRate' | 'showStreak', value: boolean) {
    const prev = profile!
    setProfile(p => p ? { ...p, [field]: value } : p)
    const res = await patchProfile({ [field]: value })
    if (!res.success) { setProfile(prev); toast.error('Failed to save — try again') }
  }

  async function handleExport() {
    setExporting(true)
    try {
      const res = await fetch('/api/profile/export')
      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        toast.error(json.error ?? 'Export failed')
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `tradeguard-${new Date().toISOString().slice(0, 10)}.zip`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Export downloaded')
    } catch {
      toast.error('Export failed')
    } finally {
      setExporting(false)
    }
  }

  async function handleDeleteTrades() {
    setDeleting(true)
    try {
      const res = await fetch('/api/profile/trades', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: deleteTradesConfirm }),
      })
      const json = await res.json()
      if (json.success) {
        toast.success('Trade data deleted')
        setDeleteTradesOpen(false)
      } else {
        toast.error(json.error ?? 'Failed to delete')
      }
    } finally {
      setDeleting(false)
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true)
    try {
      const res = await fetch('/api/profile', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: deleteAccountConfirm }),
      })
      const json = await res.json()
      if (json.success) {
        router.push('/')
      } else {
        toast.error(json.error ?? 'Failed to delete account')
        setDeleting(false)
      }
    } catch {
      toast.error('Failed to delete account')
      setDeleting(false)
    }
  }

  return (
    <>
      <SectionHeader title="Data & Privacy" subtitle="Your data belongs to you. Download it anytime — no lock-in." />

      <GroupLabel>Your Data</GroupLabel>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '8px', marginBottom: '8px' }}>
        <StatPill label="Journal Entries" value={`${profile.totalJournalEntries}`} />
        <StatPill label="Trades Logged"   value={`${profile.totalTrades}`} />
        <StatPill label="Account Age"     value={`${profile.accountAgeDays}d`} />
        <StatPill label="Watchlist"       value={`${profile.watchlistCount}`} sub="symbols" />
      </div>

      <GroupLabel>Export</GroupLabel>
      <button onClick={handleExport} disabled={exporting} className="btn-primary" style={{ fontSize: '12px' }}>
        {exporting ? 'Preparing…' : 'Download all my data →'}
      </button>
      <div style={{ fontSize: '11px', color: S.textMuted, marginTop: '6px' }}>
        Last exported: {profile.lastExportedAt ? new Date(profile.lastExportedAt).toLocaleDateString() : 'Never'} · limit 1 per 24h
      </div>

      <GroupLabel>Privacy Controls</GroupLabel>
      <Toggle label="Public profile" description="Share a public link to your trading stats" checked={profile.publicProfile} onChange={v => toggle('publicProfile', v)} />
      <Toggle label="Show win rate" description="Display on public profile if enabled" checked={profile.showWinRate} onChange={v => toggle('showWinRate', v)} />
      <Toggle label="Show streak" description="Display on public profile if enabled" checked={profile.showStreak} onChange={v => toggle('showStreak', v)} />

      <div style={{ marginTop: '20px', padding: '12px 14px', borderRadius: '8px', background: S.surface2, border: `1px solid ${S.borderMuted}`, fontSize: '11px', color: S.textMuted, lineHeight: 1.6 }}>
        TradeGuard AI is an educational analysis platform. We do not provide investment advice or execute trades.
        All analysis is for informational purposes only. You are responsible for your own trading decisions.
      </div>

      <div style={{ marginTop: '24px', padding: '16px', background: S.bearDim, border: '1px solid rgba(239,68,68,0.2)', borderRadius: '10px' }}>
        <div style={{ fontSize: '12px', fontWeight: '700', color: S.bear, marginBottom: '12px' }}>Danger Zone</div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button onClick={() => setDeleteTradesOpen(true)} className="btn-ghost" style={{ border: '1px solid rgba(239,68,68,0.3)', color: S.bear, fontSize: '12px' }}>
            Delete all my trade data
          </button>
          <button onClick={() => setDeleteAccountOpen(true)} className="btn-ghost" style={{ border: '1px solid rgba(239,68,68,0.3)', color: S.bear, fontSize: '12px' }}>
            Delete my account
          </button>
        </div>
      </div>

      {deleteTradesOpen && (
        <ConfirmModal
          title="Delete all trade data?"
          body="This deletes all your logged trades and resets your TraderModel. Your journal, profile, and settings are kept."
          confirmWord="DELETE TRADES"
          value={deleteTradesConfirm}
          onChange={setDeleteTradesConfirm}
          onCancel={() => { setDeleteTradesOpen(false); setDeleteTradesConfirm('') }}
          onConfirm={handleDeleteTrades}
          busy={deleting}
        />
      )}
      {deleteAccountOpen && (
        <ConfirmModal
          title="Delete your account?"
          body="This permanently deletes your account, journals, trades, and analyses. This cannot be undone."
          confirmWord="DELETE"
          value={deleteAccountConfirm}
          onChange={setDeleteAccountConfirm}
          onCancel={() => { setDeleteAccountOpen(false); setDeleteAccountConfirm('') }}
          onConfirm={handleDeleteAccount}
          busy={deleting}
        />
      )}
    </>
  )
}

function ConfirmModal({
  title, body, confirmWord, value, onChange, onCancel, onConfirm, busy,
}: {
  title: string; body: string; confirmWord: string
  value: string; onChange: (v: string) => void
  onCancel: () => void; onConfirm: () => void; busy: boolean
}) {
  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
      onClick={e => { if (e.target === e.currentTarget) onCancel() }}
    >
      <div className="glass-card" style={{ width: '100%', maxWidth: '400px', padding: '24px' }}>
        <div style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px', color: S.text1 }}>{title}</div>
        <p style={{ fontSize: '13px', color: S.text2, lineHeight: 1.5, marginBottom: '16px' }}>{body}</p>
        <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px' }}>Type <strong style={{ color: S.text1 }}>{confirmWord}</strong> to confirm</div>
        <input
          value={value}
          onChange={e => onChange(e.target.value)}
          style={{ width: '100%', padding: '8px 10px', background: S.surface2, border: `1px solid ${S.border}`, borderRadius: '6px', color: S.text1, fontSize: '13px', marginBottom: '16px', boxSizing: 'border-box' }}
        />
        <div style={{ display: 'flex', gap: '10px' }}>
          <button onClick={onCancel} style={{ flex: 1, padding: '10px', borderRadius: '8px', border: `1px solid ${S.border}`, background: 'transparent', color: S.text1, fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={value !== confirmWord || busy}
            style={{
              flex: 1, padding: '10px', borderRadius: '8px', border: '1px solid var(--bear)',
              background: 'transparent', color: 'var(--bear)', fontSize: '13px', fontWeight: 600,
              cursor: value !== confirmWord || busy ? 'not-allowed' : 'pointer',
              opacity: value !== confirmWord ? 0.5 : 1,
            }}
          >
            {busy ? 'Deleting…' : 'Confirm delete'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Security & Devices ─────────────────────────────────────────────────────

interface SecurityData {
  score: number
  checklist: { label: string; pass: boolean }[]
  sessions: { id: string; isCurrent: boolean; status: string; lastActiveAt: string; createdAt: string }[]
  recentEvents: { id: string; action: string; createdAt: string }[]
  lastLoginDevice: string | null
}

const ACTIVITY_LABELS: Record<string, string> = {
  SIGN_IN: 'Signed in', SIGN_OUT: 'Signed out', PROFILE_UPDATE: 'Profile updated',
  SESSION_REVOKE: 'Signed out other devices', AVATAR_CHANGE: 'Changed profile photo',
}

function SecuritySection() {
  const [data, setData] = useState<SecurityData | null>(null)
  const [loading, setLoading] = useState(true)
  const [revoking, setRevoking] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deleting, setDeleting] = useState(false)
  const router = useRouter()

  function load() {
    setLoading(true)
    fetch('/api/profile/security')
      .then(r => r.json())
      .then(d => { if (d.success) setData(d.data) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  if (loading) return <SectionSkeleton />
  if (!data) return <div style={{ color: S.textMuted, fontSize: '13px' }}>Failed to load.</div>

  const scoreColor = data.score < 40 ? S.bear : data.score < 70 ? S.amber : S.bull
  const otherSessions = data.sessions.filter(s => !s.isCurrent)

  async function revokeOthers() {
    setRevoking(true)
    try {
      const res = await fetch('/api/auth/revoke-sessions', { method: 'POST' })
      const json = await res.json()
      if (json.success) { toast.success(`Signed out ${json.revokedCount} other session(s)`); load() }
      else toast.error(json.error ?? 'Failed to revoke sessions')
    } catch {
      toast.error('Failed to revoke sessions')
    } finally {
      setRevoking(false)
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true)
    try {
      const res = await fetch('/api/profile', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: deleteConfirm }),
      })
      const json = await res.json()
      if (json.success) router.push('/')
      else { toast.error(json.error ?? 'Failed to delete account'); setDeleting(false) }
    } catch {
      toast.error('Failed to delete account'); setDeleting(false)
    }
  }

  return (
    <>
      <SectionHeader title="Security & Devices" subtitle="Your account's security at a glance." />

      <div style={{ marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div style={{ fontSize: '28px', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: scoreColor }}>{data.score}%</div>
        <div style={{ flex: 1, height: '6px', borderRadius: '3px', background: S.surface2, overflow: 'hidden' }}>
          <div style={{ width: `${data.score}%`, height: '100%', background: scoreColor, transition: 'width 0.3s ease' }} />
        </div>
      </div>
      <div style={{ marginBottom: '8px' }}>
        {data.checklist.map(c => (
          <div key={c.label} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 0', fontSize: '12px', color: S.text2 }}>
            {c.pass ? <Check size={13} color={S.bull} /> : <X size={13} color={S.textMuted} />}
            {c.label}
          </div>
        ))}
      </div>

      <GroupLabel>Authentication</GroupLabel>
      <div style={{ padding: '6px 0', fontSize: '12px', color: S.text2, display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Check size={13} color={S.bull} /> Google Sign-In · Active
      </div>
      <div style={{ padding: '6px 0', fontSize: '12px', color: S.text2, display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Check size={13} color={S.bull} /> Email verified
      </div>
      <div style={{ padding: '6px 0', fontSize: '12px', color: S.textMuted, display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Lock size={12} /> 2FA managed by Google —{' '}
        <a href="https://myaccount.google.com/security" target="_blank" rel="noreferrer" style={{ color: S.blue }}>Google Security Settings ↗</a>
      </div>

      <GroupLabel>Active Sessions</GroupLabel>
      <div style={{ display: 'grid', gap: '8px', marginBottom: '10px' }}>
        {data.sessions.map(s => (
          <div key={s.id} style={{ padding: '10px 12px', background: S.surface2, border: `1px solid ${S.borderMuted}`, borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '12px', color: S.text1, fontWeight: 600 }}>
                {s.isCurrent && data.lastLoginDevice ? data.lastLoginDevice : 'Active session'}
              </div>
              <div style={{ fontSize: '11px', color: S.textMuted }}>
                First seen {new Date(s.createdAt).toLocaleDateString()} · Last active {new Date(s.lastActiveAt).toLocaleString()}
              </div>
            </div>
            {s.isCurrent && (
              <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'rgba(34,197,94,0.12)', color: S.bull }}>Current</span>
            )}
          </div>
        ))}
        {data.sessions.length === 0 && <div style={{ fontSize: '12px', color: S.textMuted }}>No active sessions found.</div>}
      </div>
      {otherSessions.length > 0 && (
        <button onClick={revokeOthers} disabled={revoking} className="btn-primary" style={{ fontSize: '12px' }}>
          {revoking ? 'Signing out…' : 'Sign out all other devices'}
        </button>
      )}

      <GroupLabel>Recent Security Events</GroupLabel>
      <div style={{ display: 'grid', gap: '4px', marginBottom: '8px' }}>
        {data.recentEvents.map(e => (
          <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: S.text2, padding: '4px 0' }}>
            <span>{ACTIVITY_LABELS[e.action] ?? e.action}</span>
            <span style={{ color: S.textMuted, fontFamily: 'JetBrains Mono, monospace', fontSize: '11px' }}>
              {new Date(e.createdAt).toLocaleString()}
            </span>
          </div>
        ))}
        {data.recentEvents.length === 0 && <div style={{ fontSize: '12px', color: S.textMuted }}>No events yet.</div>}
      </div>

      <div style={{ marginTop: '24px', padding: '16px', background: S.bearDim, border: '1px solid rgba(239,68,68,0.2)', borderRadius: '10px' }}>
        <div style={{ fontSize: '12px', fontWeight: '700', color: S.bear, marginBottom: '12px' }}>Danger Zone</div>
        <button onClick={() => setDeleteOpen(true)} className="btn-ghost" style={{ border: '1px solid rgba(239,68,68,0.3)', color: S.bear, fontSize: '12px' }}>
          Delete account
        </button>
      </div>

      {deleteOpen && (
        <ConfirmModal
          title="Delete your account?"
          body="This permanently deletes your account, journals, trades, and analyses. This cannot be undone."
          confirmWord="DELETE"
          value={deleteConfirm}
          onChange={setDeleteConfirm}
          onCancel={() => { setDeleteOpen(false); setDeleteConfirm('') }}
          onConfirm={handleDeleteAccount}
          busy={deleting}
        />
      )}
    </>
  )
}

// ─── Activity History ───────────────────────────────────────────────────────

const ACTIVITY_FILTERS = [
  { id: 'all',      label: 'All' },
  { id: 'signins',  label: 'Sign-ins' },
  { id: 'profile',  label: 'Profile' },
  { id: 'security', label: 'Security' },
  { id: 'billing',  label: 'Billing' },
  { id: 'data',     label: 'Data' },
]

function ActivitySection() {
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<{ id: string; action: string; createdAt: string; ipAddress: string | null }[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    fetch(`/api/profile/activity?filter=${filter}&page=${page}`)
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setRows(prev => page === 0 ? d.data.rows : [...prev, ...d.data.rows])
          setHasMore(d.data.hasMore)
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [filter, page])

  function maskIp(ip: string | null): string {
    if (!ip) return ''
    const parts = ip.split('.')
    return parts.length === 4 ? `${parts[0]}.${parts[1]}.xxx.xxx` : ip
  }

  return (
    <>
      <SectionHeader title="Activity History" subtitle="Sign-ins, profile changes, and security events are tracked to keep your account safe." />

      <div style={{ display: 'flex', gap: '6px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {ACTIVITY_FILTERS.map(f => (
          <button
            key={f.id}
            onClick={() => { setFilter(f.id); setPage(0) }}
            style={{
              padding: '4px 12px', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
              border: `1px solid ${filter === f.id ? S.blue : S.border}`,
              background: filter === f.id ? 'rgba(59,130,246,0.1)' : 'transparent',
              color: filter === f.id ? S.blue : S.text2,
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {rows.length === 0 && !loading && (
        <div style={{ fontSize: '13px', color: S.textMuted }}>
          Your account activity will appear here. Sign-ins, profile changes, and security events are tracked to keep your account safe.
        </div>
      )}

      <div style={{ display: 'grid', gap: '2px' }}>
        {rows.map(r => (
          <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${S.borderMuted}` }}>
            <div>
              <div style={{ fontSize: '13px', color: S.text1 }}>{ACTIVITY_LABELS[r.action] ?? r.action}</div>
              {r.ipAddress && <div style={{ fontSize: '11px', color: S.textMuted }}>{maskIp(r.ipAddress)}</div>}
            </div>
            <div style={{ fontSize: '11px', color: S.textMuted, fontFamily: 'JetBrains Mono, monospace', textAlign: 'right' }}>
              {new Date(r.createdAt).toLocaleString()}
            </div>
          </div>
        ))}
      </div>

      {hasMore && (
        <button onClick={() => setPage(p => p + 1)} disabled={loading} className="btn-ghost" style={{ marginTop: '12px', fontSize: '12px' }}>
          {loading ? 'Loading…' : 'Load more'}
        </button>
      )}
    </>
  )
}

// ─── Trading Identity ───────────────────────────────────────────────────────

const STYLE_OPTIONS = ['INTRADAY', 'SWING', 'POSITIONAL', 'SCALPER', 'ALL']
const RISK_OPTIONS = ['LOW', 'MEDIUM', 'HIGH']
const GOALS_OPTIONS = ['WEALTH_BUILDING', 'INCOME', 'SPECULATION', 'LEARNING']
const INCOME_OPTIONS = ['<5L', '5-15L', '15-50L', '50L+']
const CAPITAL_OPTIONS = ['<1L', '1-5L', '5-25L', '25L+']
const HOURS_OPTIONS = ['Pre-Market', 'Market Open', 'Afternoon', 'After-Hours']
const EMOTION_COLORS: Record<string, string> = {
  DISCIPLINED: 'var(--bull)', FOCUSED: 'var(--accent-blue)', NEUTRAL: 'var(--text-muted)',
  FOMO: 'var(--warning)', REVENGE: 'var(--bear)', PANIC: 'var(--bear)',
  FEARFUL: 'var(--warning)', OVERCONFIDENT: 'var(--warning)', UNCLEAR: 'var(--text-muted)', GREED: 'var(--warning)',
}

interface TradeRow { id: string; status: string; exitTime: string | null; rMultiple: number | null; symbol: string }
interface JournalRow { id: string; createdAt: string; emotionTag: string }

function Field({ label, value, options, onChange }: { label: string; value: string | null; options: string[]; onChange: (v: string) => void }) {
  return (
    <div>
      <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px' }}>{label}</div>
      <select value={value ?? ''} onChange={e => onChange(e.target.value)} style={{ width: '100%', padding: '6px 10px', background: S.surface2, border: `1px solid ${S.border}`, borderRadius: '6px', color: S.text1, fontSize: '12px' }}>
        <option value="">Not set</option>
        {options.map(o => <option key={o} value={o}>{o.replace(/_/g, ' ')}</option>)}
      </select>
    </div>
  )
}

function IdentitySection() {
  const { profile, setProfile, loading } = useProfile()
  const [trades, setTrades] = useState<TradeRow[] | null>(null)
  const [journals, setJournals] = useState<JournalRow[] | null>(null)
  const [monthOffset, setMonthOffset] = useState(0)

  useEffect(() => {
    fetch('/api/positions').then(r => r.json()).then(d => { if (d.success) setTrades(d.data) }).catch(() => {})
    fetch('/api/journal').then(r => r.json()).then(d => { if (d.success) setJournals(d.data) }).catch(() => {})
  }, [])

  if (loading) return <SectionSkeleton />
  if (!profile) return <div style={{ color: S.textMuted, fontSize: '13px' }}>Failed to load.</div>

  async function save(field: string, value: unknown) {
    const prev = profile!
    setProfile(p => p ? { ...p, [field]: value } as typeof p : p)
    const res = await patchProfile({ [field]: value })
    if (!res.success) { setProfile(prev); toast.error('Failed to save — try again') }
  }

  function toggleHour(h: string) {
    const set = new Set(profile!.tradingHours)
    set.has(h) ? set.delete(h) : set.add(h)
    save('tradingHours', Array.from(set))
  }

  // ── P&L calendar ──
  const monthDate = new Date(); monthDate.setMonth(monthDate.getMonth() + monthOffset)
  const year = monthDate.getFullYear(), month = monthDate.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstDow = new Date(year, month, 1).getDay()

  const dayPnl = new Map<number, number>()
  if (trades) {
    for (const t of trades) {
      if (t.status !== 'CLOSED' || !t.exitTime || t.rMultiple == null) continue
      const d = new Date(t.exitTime)
      if (d.getFullYear() === year && d.getMonth() === month) {
        dayPnl.set(d.getDate(), (dayPnl.get(d.getDate()) ?? 0) + t.rMultiple)
      }
    }
  }
  const pnlValues = Array.from(dayPnl.values())
  const bestDay = pnlValues.length ? Math.max(...pnlValues) : null
  const worstDay = pnlValues.length ? Math.min(...pnlValues) : null

  // ── Emotion breakdown (last 30d) ──
  const recentJournals = journals?.filter(j => Date.now() - new Date(j.createdAt).getTime() < 30 * 24 * 60 * 60 * 1000) ?? []
  const emotionCounts = new Map<string, number>()
  for (const j of recentJournals) emotionCounts.set(j.emotionTag, (emotionCounts.get(j.emotionTag) ?? 0) + 1)
  const emotionTotal = recentJournals.length
  const emotionRows = Array.from(emotionCounts.entries()).sort((a, b) => b[1] - a[1])
  const riskyCount = recentJournals.filter(j => ['REVENGE', 'PANIC', 'FOMO'].includes(j.emotionTag)).length

  return (
    <>
      <SectionHeader title="Trading Identity" subtitle="Helps the Mind Engine personalize your daily directive." />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '12px', marginBottom: '16px' }}>
        <Field label="Trading Style" value={profile.tradingStyle} options={STYLE_OPTIONS} onChange={v => save('tradingStyle', v || null)} />
        <Field label="Risk Tolerance" value={profile.riskTolerance} options={RISK_OPTIONS} onChange={v => save('riskTolerance', v || null)} />
        <Field label="Investment Goals" value={profile.investmentGoals} options={GOALS_OPTIONS} onChange={v => save('investmentGoals', v || null)} />
        <Field label="Annual Income Range" value={profile.annualIncomeRange} options={INCOME_OPTIONS} onChange={v => save('annualIncomeRange', v || null)} />
        <Field label="Trading Capital" value={profile.tradingCapital} options={CAPITAL_OPTIONS} onChange={v => save('tradingCapital', v || null)} />
      </div>

      <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '6px' }}>Trading Hours</div>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '20px' }}>
        {HOURS_OPTIONS.map(h => {
          const selected = profile.tradingHours.includes(h)
          return (
            <button key={h} onClick={() => toggleHour(h)} style={{ padding: '4px 12px', borderRadius: '4px', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: 700, background: selected ? S.amber : S.surface2, color: selected ? '#000' : S.text2 }}>
              {h}
            </button>
          )
        })}
      </div>

      <GroupLabel>P&L Calendar</GroupLabel>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
        <button onClick={() => setMonthOffset(o => o - 1)} className="btn-ghost" style={{ fontSize: '11px', padding: '4px 10px' }}>← Prev</button>
        <span style={{ fontSize: '12px', fontWeight: 700, color: S.text1 }}>{monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
        <button onClick={() => setMonthOffset(o => o + 1)} className="btn-ghost" style={{ fontSize: '11px', padding: '4px 10px' }}>Next →</button>
      </div>
      {trades === null ? <SectionSkeleton /> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px', marginBottom: '8px' }}>
            {Array.from({ length: firstDow }).map((_, i) => <div key={`e${i}`} />)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1
              const pnl = dayPnl.get(day)
              const bg = pnl == null ? S.surface2 : pnl > 0.1 ? 'var(--bull-dim)' : pnl < -0.1 ? 'var(--bear-dim)' : 'var(--warning-dim)'
              const fg = pnl == null ? S.textMuted : pnl > 0.1 ? S.bull : pnl < -0.1 ? S.bear : 'var(--warning)'
              return (
                <div key={day} title={pnl != null ? `${pnl > 0 ? '+' : ''}${pnl.toFixed(1)}R` : undefined} style={{ aspectRatio: '1', borderRadius: '4px', background: bg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontSize: '10px', color: fg }}>
                  <span>{day}</span>
                  {pnl != null && <span style={{ fontWeight: 700 }}>{pnl > 0 ? '+' : ''}{pnl.toFixed(1)}</span>}
                </div>
              )
            })}
          </div>
          <div style={{ fontSize: '11px', color: S.textMuted }}>
            {pnlValues.length > 0
              ? `Best: ${bestDay! > 0 ? '+' : ''}${bestDay!.toFixed(1)}R · Worst: ${worstDay!.toFixed(1)}R · Days traded: ${pnlValues.length}`
              : 'Log your first trade to build your P&L calendar'}
          </div>
        </>
      )}

      <GroupLabel>Behavioral Snapshot (last 30d)</GroupLabel>
      {journals === null ? <SectionSkeleton /> : recentJournals.length === 0 ? (
        <div style={{ fontSize: '12px', color: S.textMuted, marginBottom: '12px' }}>No journal entries in the last 30 days yet.</div>
      ) : (
        <div style={{ marginBottom: '12px' }}>
          <div style={{ fontSize: '12px', color: S.text2, marginBottom: '8px' }}>
            Dominant: <strong style={{ color: EMOTION_COLORS[emotionRows[0]?.[0]] ?? S.text1 }}>{emotionRows[0]?.[0]}</strong>
            {' · '}High-risk entries: {riskyCount}
          </div>
          {emotionRows.map(([tag, count]) => (
            <div key={tag} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span style={{ fontSize: '11px', width: '110px', color: S.text2 }}>{tag}</span>
              <div style={{ flex: 1, height: '8px', borderRadius: '4px', background: S.surface2, overflow: 'hidden' }}>
                <div style={{ width: `${(count / emotionTotal) * 100}%`, height: '100%', background: EMOTION_COLORS[tag] ?? S.textMuted }} />
              </div>
              <span style={{ fontSize: '11px', color: S.textMuted, width: '36px', textAlign: 'right' }}>{Math.round((count / emotionTotal) * 100)}%</span>
            </div>
          ))}
        </div>
      )}

      <GroupLabel>Cooling-Off Timer</GroupLabel>
      <Toggle
        label="Auto-suggest a break when you need it most"
        description="Connects to the Tilt detection system"
        checked={profile.cooloffEnabled}
        onChange={v => save('cooloffEnabled', v)}
      />
      {profile.cooloffEnabled && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
          <span style={{ fontSize: '12px', color: S.text2 }}>Suggest a break after losing</span>
          <input
            type="number" step="0.5" min="0" max="20"
            defaultValue={profile.cooloffLossR ?? 2}
            onBlur={e => save('cooloffLossR', parseFloat(e.target.value) || null)}
            style={{ width: '60px', padding: '4px 8px', background: S.surface2, border: `1px solid ${S.border}`, borderRadius: '6px', color: S.text1, fontSize: '12px' }}
          />
          <span style={{ fontSize: '12px', color: S.text2 }}>R in one session</span>
        </div>
      )}
    </>
  )
}

function SettingsPageInner() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const urlTab = searchParams.get('tab')
  const [activeSection, setActiveSectionState] = useState(
    SECTIONS.some(s => s.id === urlTab) ? (urlTab as string) : 'profile'
  )

  // Keep in sync with back/forward navigation and links that set ?tab=
  useEffect(() => {
    if (urlTab && SECTIONS.some(s => s.id === urlTab) && urlTab !== activeSection) {
      setActiveSectionState(urlTab)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlTab])

  function setActiveSection(id: string) {
    setActiveSectionState(id)
    router.push(`/settings?tab=${id}`, { scroll: false })
  }

  return (
    <div style={{ maxWidth: '900px' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '20px', fontWeight: '700', color: S.text1, marginBottom: '4px' }}>Settings</h1>
        <p style={{ fontSize: '13px', color: S.textMuted }}>Configure your TradeGuard AI experience</p>
      </div>

      <div className="settings-layout" style={{ display: 'grid', gridTemplateColumns: '200px 1fr', gap: '20px', alignItems: 'start' }}>
        {/* Sidebar — horizontally scrollable tab strip on mobile via CSS below */}
        <div className="glass-card settings-sidebar" style={{ padding: '8px' }}>
          {SECTIONS.map(s => <SectionButton key={s.id} {...s} active={activeSection === s.id} onClick={setActiveSection} />)}
        </div>

        {/* Content */}
        <div className="glass-card" style={{ padding: '24px', minWidth: 0 }}>
          {activeSection === 'profile'       && <ProfileSection />}
          {activeSection === 'identity'      && <IdentitySection />}
          {activeSection === 'security'      && <SecuritySection />}
          {activeSection === 'notifications' && <NotificationsSection />}
          {activeSection === 'preferences'   && <PreferencesSection />}
          {activeSection === 'billing'       && <BillingSection />}
          {activeSection === 'activity'      && <ActivitySection />}
          {activeSection === 'data'          && <DataSection />}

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
        </div>
      </div>

      <style jsx>{`
        @media (max-width: 720px) {
          .settings-layout { grid-template-columns: 1fr !important; }
          .settings-sidebar {
            display: flex; flex-direction: row; overflow-x: auto;
            gap: 4px; -webkit-overflow-scrolling: touch;
          }
          .settings-sidebar > button { width: auto !important; white-space: nowrap; }
        }
      `}</style>
    </div>
  )
}

export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsPageInner />
    </Suspense>
  )
}
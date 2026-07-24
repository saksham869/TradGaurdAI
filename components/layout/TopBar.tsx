"use client"

import { useState, useEffect, useRef } from 'react'
import { Bell, Clock, RefreshCw, Bot, ChevronDown, Flame } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useProfile } from '@/lib/hooks/useProfile'
import ProfileDropdown from './ProfileDropdown'
import SmartSearch, { type SmartSearchHandle } from '@/components/research/SmartSearch'

interface TickerPrice {
  price:     number
  changePct: number
  loading:   boolean
}


interface TopBarProps {
  onOpenAssistant: () => void
}

const WATCH_TICKERS = [
  { symbol: 'SPY',      label: 'SPY', yahooSymbol: 'SPY'      },
  { symbol: 'QQQ',      label: 'QQQ', yahooSymbol: 'QQQ'      },
  { symbol: 'BTC-USD',  label: 'BTC', yahooSymbol: 'BTC-USD'  },
  { symbol: 'USDINR=X', label: '₹',   yahooSymbol: 'USDINR=X' },
]

const AVATAR_PALETTE = ['#3b82f6','#8b5cf6','#06b6d4','#10b981','#e8b339','#ec4899','#f59e0b']
function avatarColor(id: string): string {
  const h = id.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) & 0xffffff, 0)
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length]
}

export function Avatar({ profile, size = 26 }: { profile: import('@/lib/hooks/useProfile').FullProfile | null; size?: number }) {
  const initials = profile?.name
    ? profile.name.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase()
    : 'T'
  const bg = profile ? avatarColor(profile.id) : '#3b82f6'

  if (profile?.avatarUrl) {
    return (
      <img
        src={profile.avatarUrl}
        alt={profile.name ?? 'avatar'}
        style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
      />
    )
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.38, fontWeight: '800', color: '#fff',
      fontFamily: 'JetBrains Mono, monospace',
    }}>
      {initials}
    </div>
  )
}

export default function TopBar({ onOpenAssistant }: TopBarProps) {
  const router                          = useRouter()
  const [prices,      setPrices]        = useState<Record<string, TickerPrice>>({})
  const [time,        setTime]          = useState(new Date())
  const [profileOpen, setProfileOpen]   = useState(false)
  const { profile }                     = useProfile()
  const profileRef                      = useRef<HTMLDivElement>(null)
  const smartSearchRef                  = useRef<SmartSearchHandle>(null)

  async function fetchPrices() {
    await Promise.allSettled(
      WATCH_TICKERS.map(async t => {
        try {
          const res  = await fetch(`/api/prices/${encodeURIComponent(t.yahooSymbol)}`)
          const data = await res.json()
          if (data.success) {
            setPrices(prev => ({
              ...prev,
              [t.symbol]: { price: data.data.price, changePct: data.data.changePct, loading: false },
            }))
          }
        } catch {
          // keep previous value on error
        }
      })
    )
  }

  useEffect(() => {
    const initial: Record<string, TickerPrice> = {}
    WATCH_TICKERS.forEach(t => { initial[t.symbol] = { price: 0, changePct: 0, loading: true } })
    setPrices(initial)
    fetchPrices()

    const priceInterval = setInterval(fetchPrices, 60_000)
    const clockInterval = setInterval(() => setTime(new Date()), 1000)
    return () => { clearInterval(priceInterval); clearInterval(clockInterval) }
  }, [])

  // Close dropdowns on outside click
  useEffect(() => {
    function handle(e: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false)
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [])

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key === 'k') {
        e.preventDefault()
        smartSearchRef.current?.focus()
      }
      if (mod && e.shiftKey && e.key === 'A') {
        e.preventDefault()
        onOpenAssistant()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [onOpenAssistant])

  const timeStr = time.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
  const dateStr = time.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

  const streak   = profile?.streakDays ?? 0

  return (
    <header style={{
      height: '52px',
      background: 'var(--bg-surface)',
      borderBottom: '1px solid var(--border-muted)',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '0 24px', flexShrink: 0, gap: '16px',
    }}>
      {/* Live market tickers */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexShrink: 0 }}>
        {WATCH_TICKERS.map((t, i) => {
          const p = prices[t.symbol]
          const up = (p?.changePct ?? 0) >= 0
          return (
            <div key={t.symbol} style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              {i > 0 && <div style={{ width: '1px', height: '16px', background: 'var(--border-muted)' }} />}
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ fontSize: '11px', fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-muted)', fontWeight: '600' }}>
                  {t.label}
                </span>
                {p?.loading ? (
                  <RefreshCw size={10} color="var(--text-muted)" style={{ animation: 'spin 1s linear infinite' }} />
                ) : (
                  <span style={{
                    fontSize: '11px', fontFamily: 'JetBrains Mono, monospace',
                    color: up ? 'var(--bull)' : 'var(--bear)', fontWeight: '700',
                  }}>
                    {up ? '+' : ''}{p?.changePct?.toFixed(2) ?? '—'}%
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Quick search — center */}
      <div style={{ position: 'relative', flex: 1, maxWidth: '300px' }}>
        <SmartSearch
          ref={smartSearchRef}
          compact
          onSelect={sym => router.push(`/research?symbol=${encodeURIComponent(sym)}`)}
        />
      </div>

      {/* Right: clock + bell + profile */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)', fontSize: '11px' }}>
          <Clock size={11} />
          <span style={{ fontFamily: 'JetBrains Mono, monospace' }}>{timeStr} · {dateStr}</span>
        </div>

        {/* Ask TradeGuard */}
        <button
          onClick={onOpenAssistant}
          title="Ask TradeGuard (⌘⇧A)"
          style={{
            display: 'flex', alignItems: 'center', gap: '5px',
            padding: '0 10px', height: '30px',
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-default)', borderRadius: '8px',
            cursor: 'pointer', color: 'var(--text-secondary)',
            fontSize: '11px', fontFamily: 'JetBrains Mono, monospace',
            transition: 'all 0.12s',
          }}
          onMouseOver={e => { e.currentTarget.style.borderColor = 'var(--accent-blue)'; e.currentTarget.style.color = 'var(--accent-blue)' }}
          onMouseOut={e => { e.currentTarget.style.borderColor = 'var(--border-default)'; e.currentTarget.style.color = 'var(--text-secondary)' }}
        >
          <Bot size={12} />
          <span style={{ fontWeight: '600' }}>Ask</span>
          <span style={{ color: 'var(--text-muted)', fontSize: '10px' }}>⌘⇧A</span>
        </button>

        {/* Streak badge */}
        {streak > 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: '3px',
            padding: '3px 8px', borderRadius: '6px',
            background: 'rgba(232,179,57,0.12)', border: '1px solid rgba(232,179,57,0.25)',
            fontSize: '11px', fontWeight: '700', fontFamily: 'JetBrains Mono, monospace',
            color: 'var(--accent-amber, #e8b339)',
          }}>
            <Flame size={11} />
            {streak}d
          </div>
        )}

        <button
          title="Notifications — coming soon"
          style={{
            width: '30px', height: '30px', background: 'var(--bg-subtle)',
            border: '1px solid var(--border-default)', borderRadius: '8px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'default', color: 'var(--text-muted)', opacity: 0.5,
          }}
        >
          <Bell size={13} />
        </button>

        {/* Profile dropdown */}
        <div ref={profileRef} style={{ position: 'relative' }}>
          <button
            onClick={() => setProfileOpen(!profileOpen)}
            style={{
              display: 'flex', alignItems: 'center', gap: '7px',
              padding: '4px 8px 4px 4px', borderRadius: '10px',
              border: '1px solid var(--border-default)', background: 'var(--bg-subtle)',
              cursor: 'pointer', transition: 'all 0.15s ease',
            }}
          >
            <Avatar profile={profile} size={26} />
            {profile && (
              <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-secondary)', maxWidth: '90px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {profile.name}
              </span>
            )}
            <ChevronDown size={11} color="var(--text-muted)" />
          </button>

          {profileOpen && (
            <ProfileDropdown profile={profile} onClose={() => setProfileOpen(false)} />
          )}
        </div>
      </div>
    </header>
  )
}

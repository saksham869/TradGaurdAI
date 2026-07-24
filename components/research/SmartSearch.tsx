"use client"

import { useState, useEffect, useRef, useCallback, useMemo, forwardRef, useImperativeHandle } from 'react'
import { Search, X, Clock } from 'lucide-react'
import type { SymbolEntry } from '@/lib/data/symbol-search'

export type SymbolMeta = Pick<SymbolEntry, 'symbol' | 'name' | 'ticker' | 'exchange' | 'flag' | 'currency' | 'assetClass'>

export interface SmartSearchHandle {
  focus: () => void
}

interface SmartSearchProps {
  onSelect: (ticker: string, meta: SymbolMeta) => void
  compact?: boolean
  placeholder?: string
}

const RECENT_KEY = 'tg_recent_symbols'
const MAX_RECENT = 5
const DEBOUNCE_MS = 200

function s(symbol: string, name: string, ticker: string, exchange: string, flag: string, currency: string, assetClass: SymbolMeta['assetClass'] = 'STOCK'): SymbolMeta {
  return { symbol, name, ticker, exchange, flag, currency, assetClass }
}

const POPULAR_GROUPS: Array<{ flag: string; label: string; items: SymbolMeta[] }> = [
  {
    flag: '🇮🇳', label: 'India', items: [
      s('RELIANCE', 'Reliance Industries', 'RELIANCE.NS', 'NSE', '🇮🇳', 'INR'),
      s('TCS', 'Tata Consultancy Services', 'TCS.NS', 'NSE', '🇮🇳', 'INR'),
      s('HDFCBANK', 'HDFC Bank', 'HDFCBANK.NS', 'NSE', '🇮🇳', 'INR'),
      s('INFY', 'Infosys', 'INFY.NS', 'NSE', '🇮🇳', 'INR'),
      s('WIPRO', 'Wipro', 'WIPRO.NS', 'NSE', '🇮🇳', 'INR'),
      s('BAJFINANCE', 'Bajaj Finance', 'BAJFINANCE.NS', 'NSE', '🇮🇳', 'INR'),
    ],
  },
  {
    flag: '🇺🇸', label: 'US', items: [
      s('AAPL', 'Apple', 'AAPL', 'NASDAQ', '🇺🇸', 'USD'),
      s('NVDA', 'NVIDIA', 'NVDA', 'NASDAQ', '🇺🇸', 'USD'),
      s('TSLA', 'Tesla', 'TSLA', 'NASDAQ', '🇺🇸', 'USD'),
      s('MSFT', 'Microsoft', 'MSFT', 'NASDAQ', '🇺🇸', 'USD'),
      s('GOOGL', 'Alphabet', 'GOOGL', 'NASDAQ', '🇺🇸', 'USD'),
      s('AMZN', 'Amazon', 'AMZN', 'NASDAQ', '🇺🇸', 'USD'),
    ],
  },
  {
    flag: '₿', label: 'Crypto', items: [
      s('BTC', 'Bitcoin', 'BTC-USD', 'CRYPTO', '₿', 'USD', 'CRYPTO'),
      s('ETH', 'Ethereum', 'ETH-USD', 'CRYPTO', '₿', 'USD', 'CRYPTO'),
      s('SOL', 'Solana', 'SOL-USD', 'CRYPTO', '₿', 'USD', 'CRYPTO'),
      s('BNB', 'BNB', 'BNB-USD', 'CRYPTO', '₿', 'USD', 'CRYPTO'),
    ],
  },
  {
    flag: '💱', label: 'Forex', items: [
      s('EURUSD', 'Euro / US Dollar', 'EURUSD=X', 'FOREX', '💱', 'USD', 'FOREX'),
      s('USDINR', 'US Dollar / Indian Rupee', 'INR=X', 'FOREX', '💱', 'INR', 'FOREX'),
      s('GBPUSD', 'British Pound / US Dollar', 'GBPUSD=X', 'FOREX', '💱', 'USD', 'FOREX'),
    ],
  },
  {
    flag: '🪙', label: 'Commodities', items: [
      s('GOLD', 'Gold Futures', 'GC=F', 'COMMODITY', '🪙', 'USD', 'COMMODITY'),
      s('CRUDE', 'Crude Oil WTI', 'CL=F', 'COMMODITY', '🪙', 'USD', 'COMMODITY'),
    ],
  },
]

function loadRecent(): SymbolMeta[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(RECENT_KEY)
    return raw ? (JSON.parse(raw) as SymbolMeta[]) : []
  } catch {
    return []
  }
}

function saveRecent(entries: SymbolMeta[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(entries))
  } catch {
    // localStorage unavailable (private mode, quota) — recents just won't persist
  }
}

const SmartSearch = forwardRef<SmartSearchHandle, SmartSearchProps>(function SmartSearch({ onSelect, compact = false, placeholder }, ref) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [focusIdx, setFocusIdx] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [results, setResults] = useState<SymbolMeta[]>([])
  const [hasSearched, setHasSearched] = useState(false)
  const [recent, setRecent] = useState<SymbolMeta[]>([])

  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reqIdRef = useRef(0)

  useEffect(() => { setRecent(loadRecent()) }, [])

  useImperativeHandle(ref, () => ({
    focus: () => { inputRef.current?.focus(); setOpen(true) },
  }))

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)

    const q = query.trim()
    if (!q) {
      setResults([])
      setHasSearched(false)
      setLoading(false)
      setError(false)
      return
    }

    setLoading(true)
    setError(false)
    const myReqId = ++reqIdRef.current

    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/symbols?q=${encodeURIComponent(q)}&limit=8`)
        const json = await res.json()
        if (myReqId !== reqIdRef.current) return
        if (json.success) {
          setResults(json.data.results ?? [])
          setError(false)
        } else {
          setResults([])
          setError(true)
        }
      } catch {
        if (myReqId !== reqIdRef.current) return
        setResults([])
        setError(true)
      } finally {
        if (myReqId === reqIdRef.current) {
          setLoading(false)
          setHasSearched(true)
        }
      }
    }, DEBOUNCE_MS)

    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [query])

  const showingPopular = query.trim().length === 0
  const visibleItems: SymbolMeta[] = useMemo(() => {
    if (showingPopular) return [...recent, ...POPULAR_GROUPS.flatMap(g => g.items)]
    return results
  }, [showingPopular, recent, results])

  const selectItem = useCallback((item: SymbolMeta) => {
    const next = [item, ...recent.filter(r => r.ticker !== item.ticker)].slice(0, MAX_RECENT)
    setRecent(next)
    saveRecent(next)
    setQuery('')
    setResults([])
    setOpen(false)
    onSelect(item.ticker, item)
  }, [recent, onSelect])

  function clearRecent() {
    setRecent([])
    saveRecent([])
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur(); return }
    if (!open) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setFocusIdx(f => Math.min(f + 1, visibleItems.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setFocusIdx(f => Math.max(f - 1, 0)) }
    if (e.key === 'Enter') {
      e.preventDefault()
      const item = visibleItems[focusIdx]
      if (item) selectItem(item)
    }
    if (e.key === 'Tab') setOpen(false)
  }

  const rowHeight = compact ? 44 : 48

  return (
    <div ref={containerRef} className="smart-search-container" style={{ position: 'relative', width: '100%' }}>
      <div style={{ position: 'relative' }}>
        <Search
          size={compact ? 13 : 14}
          color="var(--text-muted)"
          style={{ position: 'absolute', left: compact ? 10 : 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
        />
        <input
          ref={inputRef}
          className={compact ? 'smart-search-input' : 'input-field smart-search-input'}
          style={compact ? {
            width: '100%', padding: '6px 10px 6px 30px',
            background: 'var(--bg-subtle)', border: '1px solid var(--border-muted)',
            borderRadius: '8px', color: 'var(--text-primary)',
            fontSize: '12px', fontFamily: 'JetBrains Mono, monospace',
            outline: 'none', textTransform: 'uppercase', transition: 'border-color 0.15s',
          } : {
            paddingLeft: '36px', fontFamily: 'JetBrains Mono, monospace',
            textTransform: 'uppercase', width: '100%',
          }}
          placeholder={placeholder ?? (compact ? '⌘K  Quick search…' : 'Search any stock, crypto, forex — e.g. AAPL, RELIANCE, BTC')}
          value={query}
          onChange={e => { setQuery(e.target.value); setFocusIdx(0) }}
          onFocus={() => { setOpen(true); setFocusIdx(0) }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          spellCheck={false}
        />
        {query && (
          <button
            type="button"
            onMouseDown={e => { e.preventDefault(); setQuery(''); inputRef.current?.focus() }}
            title="Clear"
            style={{
              position: 'absolute', right: compact ? 8 : 10, top: '50%', transform: 'translateY(-50%)',
              background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)',
              display: 'flex', alignItems: 'center', padding: 2,
            }}
          >
            <X size={12} />
          </button>
        )}
      </div>

      {open && (
        <div
          className="smart-search-dropdown"
          style={{
            position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 1000,
            marginTop: '4px', borderRadius: '10px', overflow: 'hidden',
            background: 'var(--bg-surface)', border: '1px solid var(--border-default)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)', maxHeight: '420px', overflowY: 'auto',
          }}
        >
          {showingPopular && (
            <>
              {recent.length > 0 && (
                <div>
                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '8px 12px 4px', fontSize: '10px', fontWeight: 700,
                    color: 'var(--text-muted)', letterSpacing: '0.08em', textTransform: 'uppercase',
                  }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Clock size={10} /> Recent</span>
                    <button
                      type="button"
                      onMouseDown={e => { e.preventDefault(); clearRecent() }}
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '10px', cursor: 'pointer', textTransform: 'none', letterSpacing: 0 }}
                    >
                      Clear
                    </button>
                  </div>
                  {recent.map((item, i) => (
                    <ResultRow key={`recent-${item.ticker}`} item={item} focused={i === focusIdx} rowHeight={rowHeight} onSelect={selectItem} onHover={() => setFocusIdx(i)} />
                  ))}
                </div>
              )}
              {POPULAR_GROUPS.map(group => {
                const startIdx = recent.length + POPULAR_GROUPS.slice(0, POPULAR_GROUPS.indexOf(group)).reduce((n, g) => n + g.items.length, 0)
                return (
                  <div key={group.label}>
                    <div style={{
                      padding: '8px 12px 4px', fontSize: '10px', fontWeight: 700,
                      color: 'var(--text-muted)', letterSpacing: '0.08em', textTransform: 'uppercase',
                      display: 'flex', alignItems: 'center', gap: 5,
                    }}>
                      <span>{group.flag}</span> {group.label}
                    </div>
                    {group.items.map((item, i) => (
                      <ResultRow key={item.ticker} item={item} focused={startIdx + i === focusIdx} rowHeight={rowHeight} onSelect={selectItem} onHover={() => setFocusIdx(startIdx + i)} />
                    ))}
                  </div>
                )
              })}
            </>
          )}

          {!showingPopular && loading && (
            <div style={{ padding: '4px 0' }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{ height: rowHeight, display: 'flex', alignItems: 'center', padding: '0 14px', gap: 10 }}>
                  <div className="skeleton" style={{ width: 16, height: 16 }} />
                  <div className="skeleton" style={{ width: 70, height: 10 }} />
                  <div className="skeleton" style={{ flex: 1, height: 10 }} />
                </div>
              ))}
            </div>
          )}

          {!showingPopular && !loading && error && (
            <div style={{ padding: '20px 16px', textAlign: 'center' }}>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: 4 }}>
                Search unavailable — type the ticker directly
              </p>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
                e.g. RELIANCE.NS · AAPL · BTC-USD · GC=F
              </p>
            </div>
          )}

          {!showingPopular && !loading && !error && hasSearched && results.length === 0 && (
            <div style={{ padding: '20px 16px', textAlign: 'center' }}>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: 4 }}>
                No results for &lsquo;{query.trim()}&rsquo;
              </p>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
                Try: RELIANCE.NS (NSE India) · AAPL (US) · BTC-USD (Crypto)
              </p>
            </div>
          )}

          {!showingPopular && !loading && !error && results.length > 0 && (
            <div>
              {results.map((item, i) => (
                <ResultRow key={item.ticker} item={item} focused={i === focusIdx} rowHeight={rowHeight} onSelect={selectItem} onHover={() => setFocusIdx(i)} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
})

export default SmartSearch

function ResultRow({ item, focused, rowHeight, onSelect, onHover }: {
  item: SymbolMeta
  focused: boolean
  rowHeight: number
  onSelect: (item: SymbolMeta) => void
  onHover: () => void
}) {
  return (
    <div
      className="smart-search-row"
      onMouseDown={() => onSelect(item)}
      onMouseEnter={onHover}
      style={{
        height: rowHeight, minHeight: 44, display: 'flex', alignItems: 'center', gap: 10,
        padding: '0 14px', cursor: 'pointer',
        background: focused ? 'var(--bg-hover)' : 'transparent',
        borderLeft: focused ? '2px solid var(--border-active)' : '2px solid transparent',
        transition: 'background 0.1s',
      }}
    >
      <span style={{ fontSize: 15, flexShrink: 0 }}>{item.flag}</span>
      <span style={{
        fontFamily: 'JetBrains Mono, monospace', fontWeight: 700, fontSize: 12,
        color: 'var(--text-primary)', flexShrink: 0, minWidth: 90,
      }}>
        {item.symbol}
      </span>
      <span style={{
        fontSize: 12, color: 'var(--text-secondary)', overflow: 'hidden',
        textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0,
      }}>
        {item.name}
      </span>
      <span style={{
        fontSize: 9, padding: '2px 7px', borderRadius: 4, background: 'var(--bg-subtle)',
        color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace', fontWeight: 600, flexShrink: 0,
      }}>
        {item.exchange}
      </span>
    </div>
  )
}
"use client"

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Zap, X } from 'lucide-react'
import { toast } from 'sonner'
import { notifyPlanChanged } from '@/lib/planEvents'

declare global {
  interface Window { Razorpay?: any }
}

let razorpayScriptPromise: Promise<void> | null = null
function loadRazorpayScript(): Promise<void> {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve()
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve, reject) => {
      const script   = document.createElement('script')
      script.src     = 'https://checkout.razorpay.com/v1/checkout.js'
      script.onload  = () => resolve()
      script.onerror = () => reject(new Error('Failed to load payment script'))
      document.head.appendChild(script)
    })
  }
  return razorpayScriptPromise
}

interface Props {
  isPro: boolean
  label?: string
  full?: boolean
  compact?: boolean
  prefill?: { name?: string | null; email?: string | null }
}

// The single "Upgrade to PRO" trigger used everywhere in the app — settings
// billing tab, Mind Engine PRO gate, etc. Renders nothing once the caller's
// profile is already PRO (each screen shows its own "Manage/Cancel" state
// instead).
export default function UpgradeButton({ isPro, label, full, compact, prefill }: Props) {
  const [loading, setLoading]                 = useState(false)
  const [notConfiguredOpen, setNotConfiguredOpen] = useState(false)
  const router = useRouter()

  if (isPro) return null

  async function handleClick() {
    setLoading(true)
    try {
      const res  = await fetch('/api/billing/subscribe', { method: 'POST' })
      const json = await res.json()

      if (!json.success) {
        if (json.error === 'Payment provider not configured') {
          setNotConfiguredOpen(true)
          return
        }
        toast.error(typeof json.error === 'string' ? json.error : 'Payment setup failed. Try again.')
        return
      }

      const { subscriptionId, keyId } = json.data
      await loadRazorpayScript()

      const rzp = new window.Razorpay({
        key:             keyId,
        subscription_id: subscriptionId,
        name:            'TradeGuard AI',
        description:     'PRO Plan — ₹499/month',
        prefill: {
          name:  prefill?.name  ?? undefined,
          email: prefill?.email ?? undefined,
        },
        theme: { color: '#e8b339' },
        handler: async () => {
          // The Razorpay webhook activates PRO server-side (source of
          // truth). There's no push channel wired from webhook → client
          // yet, so poll briefly for the flip before declaring success —
          // bounded, so it never hangs if the webhook is slow/misconfigured.
          toast.success('Payment received — activating your PRO plan…')
          let activated = false
          for (let i = 0; i < 6; i++) {
            await new Promise(r => setTimeout(r, 1500))
            const check = await fetch('/api/profile').then(r => r.json()).catch(() => null)
            if (check?.data?.plan === 'PRO') { activated = true; break }
          }
          notifyPlanChanged()
          router.refresh()
          if (activated) {
            toast.success('Welcome to PRO! All features unlocked.')
          } else {
            toast.message('Payment confirmed. Your PRO plan is finishing activation — refresh in a moment if it isn’t reflected yet.')
          }
        },
        modal: {
          ondismiss: () => setLoading(false),
        },
      })
      rzp.on('payment.failed', () => {
        toast.error('Payment failed. No charge was made — try again.')
        setLoading(false)
      })
      rzp.open()
    } catch {
      toast.error('Payment setup failed. Try again.')
      setLoading(false)
    }
  }

  return (
    <>
      <button
        onClick={handleClick}
        disabled={loading}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
          width: full ? '100%' : undefined,
          padding: compact ? '8px 16px' : '12px 20px',
          background: loading ? 'var(--bg-subtle)' : 'var(--accent-amber, #e8b339)',
          color: loading ? 'var(--text-muted)' : '#0a0d12',
          border: 'none', borderRadius: '8px',
          fontSize: compact ? '12px' : '14px', fontWeight: 700,
          cursor: loading ? 'not-allowed' : 'pointer',
        }}
      >
        <Zap size={compact ? 12 : 15} />
        {loading ? 'Opening checkout…' : (label ?? 'Upgrade to PRO — ₹499/month')}
      </button>

      {notConfiguredOpen && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 1000,
            background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
          }}
          onClick={e => { if (e.target === e.currentTarget) setNotConfiguredOpen(false) }}
        >
          <div className="glass-card" style={{ width: '100%', maxWidth: '380px', padding: '24px', position: 'relative' }}>
            <button
              onClick={() => setNotConfiguredOpen(false)}
              style={{ position: 'absolute', top: '14px', right: '14px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
            >
              <X size={18} />
            </button>
            <div style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px', color: 'var(--text-primary)' }}>
              💳 Payment setup in progress
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '16px' }}>
              Payment processing is being configured. PRO plan will be available very soon.
              In the meantime, reply to our launch email to get early PRO access.
            </p>
            <button
              onClick={() => setNotConfiguredOpen(false)}
              style={{ width: '100%', padding: '10px', background: 'var(--bg-subtle)', color: 'var(--text-primary)', border: '1px solid var(--border-default)', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  )
}

export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { cancelSubscription } from '@/lib/payments/razorpay'
import db from '@/lib/db'

export async function POST() {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    return NextResponse.json(
      { success: false, error: 'Payment provider not configured' },
      { status: 503 }
    )
  }

  const userId = await requireAuth()

  try {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { plan: true, razorpaySubId: true },
    })
    if (!user) return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    if (user.plan !== 'PRO' || !user.razorpaySubId) {
      return NextResponse.json({ success: false, error: 'No active subscription to cancel' }, { status: 400 })
    }

    await cancelSubscription(user.razorpaySubId)

    return NextResponse.json({
      success: true,
      message: 'Your subscription will not renew. PRO access continues until the end of your current billing cycle.',
    })
  } catch (error) {
    console.error('Billing cancel error:', error)
    return NextResponse.json({ success: false, error: 'Failed to cancel subscription' }, { status: 500 })
  }
}

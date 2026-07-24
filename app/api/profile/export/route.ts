export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { PassThrough } from 'stream'
import { ZipArchive } from 'archiver'
import { getUserId } from '@/lib/auth'
import db from '@/lib/db'
import { logActivity } from '@/lib/services/activity.service'

const EXPORT_COOLDOWN_MS = 24 * 60 * 60 * 1000

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return ''
  const headers = Object.keys(rows[0])
  const escape = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [headers.join(','), ...rows.map(r => headers.map(h => escape(r[h])).join(','))].join('\n')
}

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const user = await db.user.findUnique({ where: { id: userId }, select: { lastExportedAt: true } })
  if (!user) return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })

  if (user.lastExportedAt && Date.now() - new Date(user.lastExportedAt).getTime() < EXPORT_COOLDOWN_MS) {
    const retryAfterHrs = Math.ceil((EXPORT_COOLDOWN_MS - (Date.now() - new Date(user.lastExportedAt).getTime())) / 3_600_000)
    return NextResponse.json(
      { success: false, error: `You can export again in ~${retryAfterHrs}h (once per 24h).` },
      { status: 429 }
    )
  }

  // Claim the cooldown window before doing any work, and await it — otherwise
  // two rapid requests both pass the check above before either write lands.
  await db.user.update({ where: { id: userId }, data: { lastExportedAt: new Date() } })

  // Every query here is explicitly scoped to this userId — this endpoint
  // must never leak another user's rows.
  const [journals, trades, profileRow, activity] = await Promise.all([
    db.journalEntry.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    db.trade.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    db.user.findUnique({ where: { id: userId }, select: { name: true, bio: true, plan: true, createdAt: true } }),
    db.activityLog.findMany({
      where: { userId, createdAt: { gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } },
      orderBy: { createdAt: 'desc' },
    }),
  ])

  const journalsCsv = toCsv(journals.map(j => ({
    id: j.id, date: j.createdAt.toISOString(), text: j.rawText,
    emotion: j.emotionTag, symbol: j.symbol ?? '',
  })))
  const tradesCsv = toCsv(trades.map(t => ({
    id: t.id, symbol: t.symbol, direction: t.direction,
    entry: t.entryPrice, exit: t.exitPrice ?? '', rMultiple: t.rMultiple ?? '',
    setupTag: t.setupTag ?? '', regime: t.regimeAtEntry ?? '', status: t.status,
  })))
  const activityCsv = toCsv(activity.map(a => ({
    date: a.createdAt.toISOString(), action: a.action, ip: a.ipAddress ?? '',
  })))
  const profileJson = JSON.stringify({
    name: profileRow?.name, bio: profileRow?.bio, plan: profileRow?.plan,
    memberSince: profileRow?.createdAt,
  }, null, 2)

  const archive = new ZipArchive({ zlib: { level: 9 } })
  const stream = new PassThrough()
  archive.pipe(stream)
  archive.append(journalsCsv, { name: 'journals.csv' })
  archive.append(tradesCsv, { name: 'trades.csv' })
  archive.append(activityCsv, { name: 'activity.csv' })
  archive.append(profileJson, { name: 'profile.json' })
  archive.finalize()

  logActivity(userId, 'DATA_EXPORT').catch(() => {})

  const date = new Date().toISOString().slice(0, 10)
  return new NextResponse(stream as unknown as ReadableStream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="tradeguard-${date}.zip"`,
    },
  })
}

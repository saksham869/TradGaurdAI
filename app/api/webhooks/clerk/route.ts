import { Webhook } from 'svix'
import { headers } from 'next/headers'
import { WebhookEvent } from '@clerk/nextjs/server'
import db from '@/lib/db'

export async function POST(req: Request) {
  const WEBHOOK_SECRET = process.env.CLERK_WEBHOOK_SECRET

  // Fail closed: without the signing secret we cannot verify anything, so we
  // must reject rather than throw an unhandled 500 (or worse, process unsigned).
  if (!WEBHOOK_SECRET) {
    console.error('[clerk webhook] CLERK_WEBHOOK_SECRET is not set — rejecting webhook')
    return new Response('Webhook not configured', { status: 503 })
  }

  const headerPayload = headers()
  const svix_id        = headerPayload.get('svix-id')
  const svix_timestamp = headerPayload.get('svix-timestamp')
  const svix_signature = headerPayload.get('svix-signature')

  if (!svix_id || !svix_timestamp || !svix_signature) {
    return new Response('Error occured -- no svix headers', { status: 400 })
  }

  const payload = await req.json()
  const body = JSON.stringify(payload)

  const wh = new Webhook(WEBHOOK_SECRET)
  let evt: WebhookEvent

  try {
    evt = wh.verify(body, {
      'svix-id': svix_id,
      'svix-timestamp': svix_timestamp,
      'svix-signature': svix_signature,
    }) as WebhookEvent
  } catch (err) {
    console.error('Error verifying webhook:', err)
    return new Response('Error occured', { status: 400 })
  }

  try {
    switch (evt.type) {
      // Convention in this codebase: User.id === Clerk userId (see
      // prisma/seed.ts and lib/auth.ts's lazy sync). Upsert here too, since
      // whichever of the webhook or a user's first page load lands first
      // must not crash on the other's write.
      case 'user.created':
      case 'user.updated': {
        const { id, email_addresses, first_name, last_name, image_url } = evt.data
        const email = email_addresses?.[0]?.email_address
        const name = `${first_name ?? ''} ${last_name ?? ''}`.trim() || null

        await db.user.upsert({
          where: { clerkId: id },
          create: {
            id, clerkId: id, email: email ?? `${id}@no-email.clerk`,
            name, avatarUrl: image_url ?? null, plan: 'FREE', onboarded: false,
          },
          // Don't clobber a user-uploaded avatar with Clerk's on every profile
          // edit — only sync it on creation, matching lib/auth.ts's lazy sync.
          update: { ...(email ? { email } : {}), ...(name ? { name } : {}) },
        })
        break
      }

      case 'user.deleted': {
        const { id } = evt.data
        if (!id) break
        await db.user.updateMany({
          where: { clerkId: id },
          data: {
            deletedAt: new Date(),
            email: `deleted-${id}@tradeguard.deleted`,
            name: null, bio: null, avatarUrl: null, phone: null, location: null, website: null,
          },
        })
        break
      }

      default:
        // Unknown/unhandled event types still get a 200 — Clerk retries on
        // non-2xx, and there's nothing to do for events we don't care about.
        break
    }
  } catch (err) {
    console.error(`[clerk webhook] failed to process ${evt.type}:`, err)
    return new Response('Internal error', { status: 500 })
  }

  return new Response('', { status: 200 })
}
export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { NextRequest } from 'next/server'
import { getUserId } from '@/lib/auth'
import db from '@/lib/db'
import {
  streamAssistant,
  getAssistantResponse,
  getSecondaryChainResponse,
  type ChatMessage,
} from '@/lib/ai/stream'
import { checkUserRateLimit, rateLimitResponse } from '@/lib/rate-limit'

// If the model call itself hangs (slow upstream, plan-level function-duration
// caps below what the agentic tool loop needs), don't let the client sit on
// a stream that never emits a byte — fall back to a single blocking call.
const STREAM_START_TIMEOUT_MS = 8000

console.log(`[assistant] ANTHROPIC key present: ${!!process.env.ANTHROPIC_API_KEY}`)
console.log(`[assistant] GOOGLE_AI key present: ${!!process.env.GOOGLE_AI_API_KEY}`)

export async function POST(req: NextRequest) {
  const userId = await getUserId()
  if (!userId) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 })
  }

  // Handler-level limit (independent of middleware): every message is an AI call
  if (!(await checkUserRateLimit(userId, 'assistant', 20, 60))) {
    return rateLimitResponse()
  }

  const { messages }: { messages: ChatMessage[] } = await req.json()
  if (!messages?.length) {
    return new Response(JSON.stringify({ error: 'No messages provided' }), { status: 400 })
  }

  const lastUserMessage = messages[messages.length - 1]

  // Persist user message (non-blocking)
  if (lastUserMessage?.role === 'user') {
    db.assistantMessage.create({
      data: { userId, role: 'user', content: lastUserMessage.content },
    }).catch(() => {})
  }

  const upstreamStream = streamAssistant(messages, userId)
  const reader = upstreamStream.getReader()

  let firstChunk: ReadableStreamReadResult<Uint8Array> | 'timeout'
  try {
    firstChunk = await Promise.race([
      reader.read(),
      new Promise<'timeout'>(resolve => {
        setTimeout(() => resolve('timeout'), STREAM_START_TIMEOUT_MS)
      }),
    ])
  } catch (err) {
    console.error('[assistant] stream failed before first chunk, trying fallback provider:', err)
    try {
      const text = await getSecondaryChainResponse(messages, userId)
      if (text) {
        db.assistantMessage.create({
          data: { userId, role: 'assistant', content: text },
        }).catch(() => {})
      }
      return new Response(JSON.stringify({ content: text }), {
        headers: { 'Content-Type': 'application/json' },
      })
    } catch (fallbackErr) {
      console.error('[assistant] fallback provider also failed:', fallbackErr)
      return new Response(JSON.stringify({ error: 'Assistant request failed' }), { status: 502 })
    }
  }

  if (firstChunk === 'timeout') {
    reader.cancel().catch(() => {})
    try {
      const text = await getAssistantResponse(messages, userId)
      if (text) {
        db.assistantMessage.create({
          data: { userId, role: 'assistant', content: text },
        }).catch(() => {})
      }
      return new Response(JSON.stringify({ content: text }), {
        headers: { 'Content-Type': 'application/json' },
      })
    } catch (err) {
      console.error('[assistant] fallback call failed:', err)
      return new Response(JSON.stringify({ error: 'Assistant request failed' }), { status: 502 })
    }
  }

  // Stream started in time — relay it to the client, prefixed with the
  // already-consumed first chunk, and buffer it for DB persistence.
  const responseChunks: string[] = []
  const decoder = new TextDecoder()

  const clientStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        let result = firstChunk as ReadableStreamReadResult<Uint8Array>
        while (!result.done) {
          if (result.value) {
            controller.enqueue(result.value)
            responseChunks.push(decoder.decode(result.value, { stream: true }))
          }
          result = await reader.read()
        }
        controller.close()
        const fullText = responseChunks.join('')
        if (fullText) {
          db.assistantMessage.create({
            data: { userId, role: 'assistant', content: fullText },
          }).catch(() => {})
        }
      } catch (err) {
        console.error('[assistant] stream failed mid-response:', err)
        controller.error(err)
      }
    },
  })

  return new Response(clientStream, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
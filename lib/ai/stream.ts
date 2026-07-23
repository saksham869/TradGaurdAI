// Canonical streaming helper for the Ask TradeGuard assistant.
// When ANTHROPIC_API_KEY is present: full agentic tool-calling via assistant.service.ts.
// Fallback: Azure OpenAI / GitHub Models text-only (no tool access).

import { callAzureOpenAI } from './azure-openai'
import {
  streamAssistantAgentic,
  getAssistantResponseAgentic,
  ASSISTANT_SYSTEM,
} from '../services/assistant.service'

export type { ChatMessage } from '../services/assistant.service'
import type { ChatMessage } from '../services/assistant.service'

const AZURE_FALLBACK_SYSTEM = `You are the TradeGuard AI Assistant, helping retail traders think clearly about positions, risk, market dynamics, and trading psychology.

Note: Live portfolio and market data tools require Claude (ANTHROPIC_API_KEY). In this mode you can answer general trading questions but cannot access the user's real-time data — tell them which page to check for live data only as a last resort, not as a first response.

Be concise and direct. When mentioning specific symbols, format them as $SYMBOL (e.g. $AAPL, $NIFTY, $BTC).
You are not a financial advisor. Say this once per conversation.`

export function streamAssistant(
  messages: ChatMessage[],
  userId?: string
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()

  if (process.env.ANTHROPIC_API_KEY && userId) {
    return streamAssistantAgentic(messages, userId)
  }

  // Azure / GitHub Models fallback — non-agentic, arrives as one chunk
  return new ReadableStream({
    async start(controller) {
      try {
        const text = await getFallbackProviderResponse(messages)
        controller.enqueue(encoder.encode(text))
        controller.close()
      } catch (err) {
        controller.error(err)
      }
    },
  })
}

// Exported so the route can drop straight to the secondary provider when
// the primary Claude call fails outright (bad key, billing, outage) rather
// than just when ANTHROPIC_API_KEY is unset.
export function getFallbackProviderResponse(messages: ChatMessage[]): Promise<string> {
  const conversationText = messages
    .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n')
  const fullPrompt = `${AZURE_FALLBACK_SYSTEM}\n\n---\n\n${conversationText}\n\nAssistant:`
  return callAzureOpenAI(fullPrompt, { maxTokens: 1024 })
}

// Non-streaming counterpart to streamAssistant — resolves to the full text
// in one shot. Used by the route as a fallback when the stream hasn't
// started within its start-timeout. Falls back to the secondary provider
// if the Claude call itself fails, not just when the key is unset.
export async function getAssistantResponse(
  messages: ChatMessage[],
  userId?: string
): Promise<string> {
  if (process.env.ANTHROPIC_API_KEY && userId) {
    try {
      return await getAssistantResponseAgentic(messages, userId)
    } catch (err) {
      console.error('[assistant] Claude call failed, falling back to secondary provider:', err)
      return getFallbackProviderResponse(messages)
    }
  }
  return getFallbackProviderResponse(messages)
}
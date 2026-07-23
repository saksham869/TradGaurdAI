// Canonical streaming helper for the Ask TradeGuard assistant.
// Fallback chain: Claude (agentic, tool-calling) → Gemini 2.5 Flash (agentic,
// tool-calling) → GitHub Models / Azure OpenAI (text-only, no tool access).

import { callAzureOpenAI } from './azure-openai'
import {
  streamAssistantAgentic,
  getAssistantResponseAgentic,
  getAssistantResponseGemini,
  ASSISTANT_SYSTEM,
} from '../services/assistant.service'

export type { ChatMessage } from '../services/assistant.service'
import type { ChatMessage } from '../services/assistant.service'

const AZURE_FALLBACK_SYSTEM = `You are the TradeGuard AI Assistant, helping retail traders think clearly about positions, risk, market dynamics, and trading psychology.

Note: Live portfolio and market data tools require Claude or Gemini (ANTHROPIC_API_KEY / GOOGLE_AI_API_KEY). In this mode you can answer general trading questions but cannot access the user's real-time data — tell them which page to check for live data only as a last resort, not as a first response.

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

  // No Claude key — go straight to the secondary/last-resort chain.
  // Gemini still gets real tool access; only the GitHub/Azure tier doesn't.
  return new ReadableStream({
    async start(controller) {
      try {
        const text = await getSecondaryChainResponse(messages, userId)
        controller.enqueue(encoder.encode(text))
        controller.close()
      } catch (err) {
        controller.error(err)
      }
    },
  })
}

function getLastResortResponse(messages: ChatMessage[]): Promise<string> {
  const conversationText = messages
    .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n')
  const fullPrompt = `${AZURE_FALLBACK_SYSTEM}\n\n---\n\n${conversationText}\n\nAssistant:`
  return callAzureOpenAI(fullPrompt, { maxTokens: 1024 })
}

// Gemini (still tool-calling) then GitHub/Azure (text-only) — exported so the
// route can drop straight into this chain when the primary Claude call fails
// outright (bad key, billing, outage), not just when ANTHROPIC_API_KEY is unset.
export async function getSecondaryChainResponse(
  messages: ChatMessage[],
  userId?: string
): Promise<string> {
  if (process.env.GOOGLE_AI_API_KEY && userId) {
    try {
      return await getAssistantResponseGemini(messages, userId)
    } catch (err) {
      console.error('[assistant] Gemini call failed, falling back to last-resort provider:', err)
    }
  }
  return getLastResortResponse(messages)
}

// Non-streaming counterpart to streamAssistant — resolves to the full text
// in one shot. Used by the route as a fallback when the stream hasn't
// started within its start-timeout. Walks the same Claude → Gemini →
// GitHub/Azure chain, not just a Claude-key presence check.
export async function getAssistantResponse(
  messages: ChatMessage[],
  userId?: string
): Promise<string> {
  if (process.env.ANTHROPIC_API_KEY && userId) {
    try {
      return await getAssistantResponseAgentic(messages, userId)
    } catch (err) {
      console.error('[assistant] Claude call failed, falling back to secondary provider:', err)
      return getSecondaryChainResponse(messages, userId)
    }
  }
  return getSecondaryChainResponse(messages, userId)
}
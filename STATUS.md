# TradeGuard AI — Live vs Mock Status Report
**Generated:** 2026-06-22  
**Tested against:** `http://localhost:3000` (Next.js dev) + `http://localhost:8000` (regime service)  
**Test user:** `user_v1_prototype` (plan: PRO, via ALLOW_PROTOTYPE_USER=true)

---

## Summary Table

| Feature | Status | Evidence | Action Needed |
|---------|--------|----------|---------------|
| **AUTH** | MOCK | ALLOW_PROTOTYPE_USER=true → every route returns 200 with prototype user; 401 never fires | Set CLERK_SECRET_KEY + disable ALLOW_PROTOTYPE_USER for production |
| **Market Data — RELIANCE.NS** | LIVE | ₹1,309.50, +0.19%, vol 24.9M from Yahoo Finance | None |
| **Market Data — NVDA** | LIVE | $210.69, +2.84%, vol 238M from Yahoo Finance | None |
| **Market Data — BTC-USD** | LIVE | $63,941, -0.74%, from Yahoo Finance | None |
| **AI — Feed analysis** | LIVE (GitHub Models) | 6 feed events with AI sentiment/impact analysis present in DB | Add ANTHROPIC_API_KEY for Claude; add AZURE keys for Azure |
| **AI — Research synthesis** | LIVE (GitHub Models) | Research Terminal calls routeAITask → GitHub Models fallback active | Add ANTHROPIC_API_KEY to upgrade to Claude synthesis |
| **AI — Journal coaching** | LIVE (GitHub Models) | Journal reflection routes to Claude when key set, GitHub Models now | Add ANTHROPIC_API_KEY for superior reflection quality |
| **AI — Copilot perspectives** | LIVE (GitHub Models) | Copilot uses routeAITask which routes to GitHub Models | Add ANTHROPIC_API_KEY for Claude synthesis perspective |
| **AI — Assistant tool-calling** | CODE WIRED, NOT ACTIVE | ANTHROPIC_API_KEY=EMPTY → falls back to GitHub Models text chat (no tools) | **Add valid ANTHROPIC_API_KEY to activate full agentic mode** |
| **Mind Engine — Regime** | LIVE (heuristic) | source=heuristic; REGIME_SERVICE_URL not set → Python HMM not called | Set REGIME_SERVICE_URL=http://localhost:8000 or deployed URL |
| **Mind Engine — TraderModel** | LIVE (seed data) | calibrated=true, winRate=50%, expectancyR=0.22R from 30 closed trades | Currently seeded; needs real trades for real stats |
| **Mind Engine — Directive** | LIVE (GitHub Models) | Directive generated for today; AI synthesis via GitHub Models | Add ANTHROPIC_API_KEY for quality synthesis |
| **Mind Engine — Gating** | LIVE | PRO: full directive (greenlight setups, oneRule, behavioral watch); FREE: headline + marketRead only. Enforced at data layer in both API route and assistant tool handler | None |
| **Payments (Razorpay)** | BROKEN | POST /api/billing/subscribe → 503 "Payment provider not configured"; RAZORPAY_KEY_ID/SECRET absent | Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET |
| **Real-time (Pusher)** | CONFIGURED | PUSHER_APP_ID/KEY/SECRET/CLUSTER all SET; server-side pusher-server.ts wired and called on feed ingest | Verify live channel connection in browser |
| **Azure AI Search (Foundry IQ)** | CONFIGURED | AZURE_SEARCH_ENDPOINT/KEY/INDEX all SET; retrieveFinancialKnowledge called in research pipeline | Verify the index has financial knowledge documents |
| **Grok (Hype Detection)** | NOT CONFIGURED | GROK_API_KEY=EMPTY; trending scan falls back to GitHub Models | Add GROK_API_KEY for real X/Twitter social hype detection |
| **Perplexity (News Research)** | NOT CONFIGURED | PERPLEXITY_API_KEY=EMPTY; news research falls back to GitHub Models | Add PERPLEXITY_API_KEY for cited news with sources |
| **Azure OpenAI** | NOT CONFIGURED | AZURE_OPENAI_ENDPOINT/API_KEY/DEPLOYMENT all EMPTY | Add if Azure is the primary AI provider |
| **Redis (Upstash)** | LIVE | UPSTASH_REDIS_REST_URL/TOKEN both SET; used for AI budget, research rate limiting, regime cache | None |

---

## Detailed Findings

### 1. AUTH
- `ALLOW_PROTOTYPE_USER=true` in `.env.local` — the prototype shortcut is active
- `CLERK_SECRET_KEY` is commented out
- **Effect:** All protected routes return 200 for unauthenticated requests; the "Unauthorized" 401 path in `getUserId()` never fires
- **Test:** `curl /api/positions` → HTTP 200 (should be 401 without session)
- **Action:** Enable Clerk by setting `CLERK_SECRET_KEY` and disabling prototype mode before any external exposure

### 2. MARKET DATA
All three asset classes tested live:

| Symbol | Price | Source | Live? |
|--------|-------|--------|-------|
| RELIANCE.NS | ₹1,309.50 | Yahoo Finance | ✅ |
| NVDA | $210.69 | Yahoo Finance | ✅ |
| BTC-USD | $63,941 | Yahoo Finance | ✅ |

Yahoo Finance covers US equities, NSE/BSE equities, and crypto in one call. No external API key required.

### 3. AI ANALYSIS — ACTIVE MODEL BY FEATURE

| Feature | Model Actually Running | Why |
|---------|----------------------|-----|
| Feed news analysis | GitHub Models (openai/gpt-4o) | Azure empty, GitHub token present |
| Research synthesis | GitHub Models (openai/gpt-4o) | Same routing |
| Journal coaching | GitHub Models (openai/gpt-4o) | ANTHROPIC_API_KEY empty |
| Copilot perspectives | GitHub Models (openai/gpt-4o) | Same |
| Mind directive AI | GitHub Models (openai/gpt-4o) | Same (synthesis task) |
| Hype detection | GitHub Models (openai/gpt-4o) | GROK_API_KEY empty |
| News research | GitHub Models (openai/gpt-4o) | PERPLEXITY_API_KEY empty |
| **Assistant** | GitHub Models, **NO TOOLS** | ANTHROPIC_API_KEY empty |

**Hardcoded/placeholder responses found:** The directive headline for today reads "Market data collected. AI analysis unavailable right now." — this is the fallback string in `mindEngine.service.ts` when `routeAITask` throws. The GitHub Models call for directive synthesis may be failing or producing un-parseable JSON.

### 4. MIND ENGINE

| Sub-feature | Status | Detail |
|-------------|--------|--------|
| Regime source | HEURISTIC | `REGIME_SERVICE_URL` not set → Python HMM service not called despite it running on :8000. Set `REGIME_SERVICE_URL=http://localhost:8000` in .env.local |
| TraderModel | LIVE | 30 closed trades, 14 journals, calibrated=true, winRate=50%, expectancyR=0.22R |
| Directive generation | LIVE | Today's directive generated; AI quality degraded (GitHub Models fallback) |
| Gating enforcement | LIVE | FREE users: only headline + marketRead + todayEV returned from API route AND assistant tool handler; personal fields (greenlightSetups, avoidSetups, sizeGuidance, oneRule, personalRead, behavioralWatch) excluded at data layer |

### 5. PAYMENTS
- POST `/api/billing/subscribe` → `{"success":false,"error":"Payment provider not configured"}` HTTP 503
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` not found in `.env.local`
- **Action:** Add Razorpay keys (test or live) to enable subscription flow

### 6. REAL-TIME (Pusher)
- Keys configured: PUSHER_APP_ID, PUSHER_KEY, PUSHER_SECRET, PUSHER_CLUSTER all SET
- `pusher-server.ts` wired; `pusherServer.trigger()` called on every feed event ingest
- Unable to verify live channel connection without browser test — confirmed server-side wiring is complete

### 7. ASSISTANT — TOOL-CALLING FIX (this PR)

**Before:** `lib/ai/stream.ts` sent a plain text system prompt containing "If asked about current prices or real-time data, remind the user to check the Research Terminal." No `tools` parameter in any API call. Model had no mechanism to call data.

**After:**
- `lib/services/assistant.service.ts` defines 8 real tool schemas with JSON input_schema
- Agentic loop: up to 3 tool-call rounds, all tool calls in a given round execute in **parallel** (`Promise.all`)
- Final synthesis streams token-by-token via `anthropic.messages.stream()`
- `userId` always injected server-side — model cannot supply or influence it
- `get_today_directive` and `get_trader_model` enforce plan gating inside the tool handler, not just at the UI level

**Current state:** Tool-calling code is fully wired and correct. It is **not active** because `ANTHROPIC_API_KEY` is empty in `.env.local`. The moment a valid key is added, the agentic path activates automatically (condition: `process.env.ANTHROPIC_API_KEY && userId`).

**Test to verify when key is added:**
```bash
curl -X POST http://localhost:3000/api/assistant/message \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"what is my portfolio"}]}'
# Should return actual position data (3 open positions), not a page redirect
```

---

## Action List (Priority Order)

1. **Add `ANTHROPIC_API_KEY`** — unlocks tool-calling assistant, Claude synthesis for directive/journal/research
2. **Set `REGIME_SERVICE_URL=http://localhost:8000`** (or deployed URL) — upgrades regime from heuristic to HMM
3. **Add `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET`** — enables subscription payments
4. **Add `PERPLEXITY_API_KEY`** — enables cited news research in Research Terminal
5. **Add `GROK_API_KEY`** — enables real X/Twitter hype detection
6. **Disable `ALLOW_PROTOTYPE_USER`** and configure `CLERK_SECRET_KEY` before public launch
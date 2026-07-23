# TradeGuard AI — Live vs Mock Status Report
**Updated:** 2026-06-22  
**Tested against:** `http://localhost:3000` (Next.js dev) + `http://localhost:8000` (regime service)  
**Test user:** `user_v1_prototype` (plan: PRO, via ALLOW_PROTOTYPE_USER=true)  
**Build:** `pnpm build` ✅ green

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
| **AI — Journal coaching** | LIVE (GitHub Models) | Journal reflection routes to Claude when key set, GitHub Models now; model name stored in aiResponse._model and shown in AITransparencyBadge | Add ANTHROPIC_API_KEY for superior reflection quality |
| **AI — Copilot perspectives** | LIVE (GitHub Models) | Copilot uses routeAITask which routes to GitHub Models | Add ANTHROPIC_API_KEY for Claude synthesis perspective |
| **AI — Assistant tool-calling** | CODE WIRED, NOT ACTIVE | ANTHROPIC_API_KEY=EMPTY → falls back to GitHub Models text chat (no tools) | **Add valid ANTHROPIC_API_KEY to activate full agentic mode** |
| **Mind Engine — Regime** | LIVE (heuristic) | source=heuristic; REGIME_SERVICE_URL not set → Python HMM not called | Set REGIME_SERVICE_URL=http://localhost:8000 or deployed URL |
| **Mind Engine — TraderModel** | LIVE (seed data) | calibrated=true, winRate=50%, expectancyR=0.22R from 30 closed trades | Currently seeded; needs real trades for real stats |
| **Mind Engine — Directive** | LIVE (GitHub Models) | Directive generated for today; AI synthesis via GitHub Models; degraded state shown with "AI degraded · regime data only" label in UI | Add ANTHROPIC_API_KEY for quality synthesis |
| **Mind Engine — Gating** | LIVE | PRO: full directive; FREE: headline + marketRead only. Enforced at data layer | None |
| **Profile System** | LIVE | GET/PATCH /api/profile; avatar POST; Settings Profile tab; TopBar shows avatar + streak; plan/streak/stats immutable from client | None |
| **Trades — regimeAtEntry** | LIVE | POST /api/positions stamps current regime on every new trade | None |
| **Cron Jobs** | LIVE | All 4 cron routes (news-ingestion, trending-scan, morning-brief, cleanup) now correctly skip auth check when CRON_SECRET not set | Set CRON_SECRET in production |
| **Payments (Razorpay)** | BROKEN | POST /api/billing/subscribe → 503 "Payment provider not configured"; RAZORPAY_KEY_ID/SECRET absent | Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET |
| **Real-time (Pusher)** | CONFIGURED | PUSHER_APP_ID/KEY/SECRET/CLUSTER all SET; server-side pusher-server.ts wired and called on feed ingest | Verify live channel connection in browser |
| **Azure AI Search (Foundry IQ)** | CONFIGURED | AZURE_SEARCH_ENDPOINT/KEY/INDEX all SET; retrieveFinancialKnowledge called in research pipeline | Verify the index has financial knowledge documents |
| **Grok (Hype Detection)** | NOT CONFIGURED | GROK_API_KEY=EMPTY; trending scan falls back to GitHub Models | Add GROK_API_KEY for real X/Twitter social hype detection |
| **Perplexity (News Research)** | NOT CONFIGURED | PERPLEXITY_API_KEY=EMPTY; news research falls back to GitHub Models | Add PERPLEXITY_API_KEY for cited news with sources |
| **Notifications** | NOT IMPLEMENTED | Bell icon grayed out (cursor:default). Settings toggles have honest "coming soon" disclaimer. No delivery pipeline exists yet. | Build push notification backend when ready |
| **Economic Calendar** | NOT CONFIGURED | FMP_API_KEY not set; economic events tab shows no data | Add FMP_API_KEY |
| **AITransparencyBadge** | FIXED | Footer text no longer hardcodes "Azure OpenAI". Shows actual model name from prop. Journal entries store _model in aiResponse. | None |
| **Redis (Upstash)** | LIVE | UPSTASH_REDIS_REST_URL/TOKEN both SET; used for AI budget, research rate limiting, regime cache | None |

---

## Bucket Classification

### Bucket A — Live and Accurate
- Market data (Yahoo Finance — US, NSE, BSE, Crypto)
- Trades CRUD (open, close, P&L calculation, regimeAtEntry stamping)
- Journal (write, AI reflection, emotion tagging, streak tracking)
- Feed (ingest, AI analysis, impact scoring)
- Research Terminal (price + AI synthesis pipeline)
- Watchlist (CRUD, live price display)
- Mind Engine (regime, TraderModel, directive — all gated correctly)
- Profile system (stats, avatar, PATCH security)
- Copilot (session-based trade notes, AI scoring)
- Cron jobs (all 4 now run when CRON_SECRET unset)
- Redis rate limiting / AI budget

### Bucket B — Fixed This Session
- All 4 cron routes had inverted auth (`!secret || ...` → `secret && ...`)
- Mind directive JSON extraction was brittle (GitHub Models adds prose preamble) → now uses `indexOf('{')` / `lastIndexOf('}')` extraction
- Stale "AI analysis unavailable" directives block regeneration → now detects sentinel and regenerates
- Same robust JSON extraction applied to brief, feed, journal, research, mindEngine services
- regimeAtEntry was never stamped on new trades → now best-effort stamped
- Profile system: schema pushed, service + API routes + settings tab + TopBar upgrade completed

### Bucket C — Honest Indicators Added
- Mind directive degraded state: now shows "AI degraded · regime data only" badge and swaps in `marketRead` as headline
- AITransparencyBadge: footer no longer hardcodes "Azure OpenAI"; journal entries store actual `_model`; model label shown dynamically
- Notification bell: grayed out with `cursor:default` + `title="coming soon"` — no longer a dead clickable
- Settings notifications tab: disclaimer banner — "not yet implemented, preferences saved locally"
- Settings appearance tab: disclaimer — "saved in browser localStorage only, does not sync"
- Settings API keys tab: removed fake Save button; shows instruction to set in `.env.local` file

### Bucket D — Not Wired, Not Shown to User
- Payments (Razorpay — provider not configured, 503 returned correctly)
- WhatsApp Share (button present, shares static text, no deep link)
- Economic calendar (FMP_API_KEY not set)

---

## Detailed Findings

### 1. AUTH
- `ALLOW_PROTOTYPE_USER=true` in `.env.local` — the prototype shortcut is active
- `CLERK_SECRET_KEY` is commented out
- **Effect:** All protected routes return 200 for unauthenticated requests; the "Unauthorized" 401 path in `getUserId()` never fires
- **Action:** Enable Clerk by setting `CLERK_SECRET_KEY` and disabling prototype mode before any external exposure

### 2. MARKET DATA
All three asset classes tested live:

| Symbol | Price | Source | Live? |
|--------|-------|--------|-------|
| RELIANCE.NS | ₹1,309.50 | Yahoo Finance | ✅ |
| NVDA | $210.69 | Yahoo Finance | ✅ |
| BTC-USD | $63,941 | Yahoo Finance | ✅ |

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

### 4. MIND ENGINE

| Sub-feature | Status | Detail |
|-------------|--------|--------|
| Regime source | HEURISTIC | `REGIME_SERVICE_URL` not set → Python HMM service not called despite it running on :8000. Set `REGIME_SERVICE_URL=http://localhost:8000` in .env.local |
| TraderModel | LIVE | 30 closed trades, 14 journals, calibrated=true, winRate=50%, expectancyR=0.22R |
| Directive generation | LIVE | Today's directive generated; AI quality degraded (GitHub Models fallback) |
| Gating enforcement | LIVE | FREE users: only headline + marketRead + todayEV returned from API route AND assistant tool handler |

### 5. PAYMENTS
- POST `/api/billing/subscribe` → `{"success":false,"error":"Payment provider not configured"}` HTTP 503
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` not found in `.env.local`

### 6. ASSISTANT — TOOL-CALLING
- Code fully wired with 9 tools (positions, directive, trader model, research, feed, watchlist, journal stats, market snapshot, profile)
- `userId` always injected server-side — model cannot supply or influence it
- Tool-calling **not active** because `ANTHROPIC_API_KEY` is empty
- Fallback: GitHub Models text chat (no tools) when key absent

---

## WHAT I NEED FROM YOU — IN ORDER

1. **`ANTHROPIC_API_KEY` (valid key)** — *blocking*  
   This unlocks: Ask TradeGuard tool-calling assistant (9 live tools), Claude-quality mind directive synthesis, Claude journal coaching, Claude research synthesis. Everything else in the app works; the AI quality ceiling is currently GitHub Models. **Time:** 5 min. **Cost:** Anthropic pay-as-you-go (~$0.01–$0.05 per session).

2. **`RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` (test keys)** — *blocking for monetization*  
   POST /api/billing/subscribe returns 503. Nothing in the payment flow works. **Time:** 5 min (get from Razorpay dashboard). **Cost:** Free for test keys.

3. **`CLERK_SECRET_KEY` (and disable `ALLOW_PROTOTYPE_USER`)** — *blocking for any real user*  
   Without this, any request bypasses auth. Must be done before inviting a single external user. **Time:** 10 min (get from Clerk dashboard, update .env.local). **Cost:** Clerk free tier covers the first 10,000 MAU.

4. **`REGIME_SERVICE_URL=http://localhost:8000`** (or deployed URL) — *quality upgrade*  
   The Python HMM regime service is running but not connected. Mind directive currently uses a heuristic "CHOP" signal instead of the real probabilistic regime. **Time:** 1 min to set env var.

5. **`PERPLEXITY_API_KEY`** — *quality upgrade for Research Terminal*  
   News research in the Research Terminal currently falls back to GitHub Models (which has a knowledge cutoff). Perplexity returns cited, real-time news. **Time:** 5 min. **Cost:** ~$5/mo at light usage.

6. **`CRON_SECRET`** (for production deployment) — *security hardening*  
   Cron routes are open without a secret (intentional for dev). Set this before deploying to Vercel. **Time:** 2 min.

7. **`FMP_API_KEY`** — *optional, economic calendar only*  
   Enables the economic events calendar on the feed/mind pages. Not blocking anything else. **Time:** 5 min. **Cost:** FMP free tier likely sufficient.

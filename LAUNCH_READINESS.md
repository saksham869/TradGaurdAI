# TRADEGUARD AI — LAUNCH READINESS CHECKLIST
### Everything to correct and secure before launching all features
*Work top to bottom — tiers are ordered by blast radius.
Evidence basis: Live-vs-Mock report (2026-06-22), DESIGN.md, hackathon doc, live-site fetch,
and `package.json` on main (next 14.2.5 confirmed).
**Updated 2026-07-13** after the P0 security pass — see the P0 status line below.*

**Definition of launch-ready:** every P0–P4 box checked. P5 improves the launch; it does not
gate it. If a box cannot be checked, the feature it protects ships disabled — never half-secured.

---

## P0 — SECURITY (do today; the URL is already public)

**Status after the 2026-07-13 security pass:** items 1, 3, 4, 5, 7, 8, 10, 12 are CLOSED IN CODE
(commits `3fc9fc8` → `7aaf76f`). Items 2, 6, 9 need **founder action** — they are env/console
work no code change can do. Item 13 (Zod) remains OPEN.

- [x] **1. Patch CVE-2025-29927 (middleware auth bypass).** DONE — `next 14.2.5 → 14.2.35`
      (fix landed in 14.2.25). Defense-in-depth added: middleware now 403s any request
      carrying `x-middleware-subrequest`, so a regression can't reopen the bypass.
      Verified at runtime: crafted header → `403`. CVE no longer appears in `pnpm audit`.
- [ ] **2. Turn real auth on.** ⚠️ **FOUNDER ACTION — THE LAST OPEN DOOR.** Code is ready:
      prototype user is now hard-gated to `NODE_ENV === 'development'` and can no longer be
      switched on in production by any env var; a boot assertion makes the production server
      REFUSE to start without `CLERK_SECRET_KEY`. Still required from you:
      Vercel → Env: set `CLERK_SECRET_KEY` + `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
      (+ `CLERK_WEBHOOK_SECRET`), delete `ALLOW_PROTOTYPE_USER`, redeploy.
      Verify: `curl -o /dev/null -w "%{http_code}" https://<app>/api/positions` → `401`.
- [x] **3. Auth inside handlers, not only middleware.** DONE — audited all 37 routes. Six
      (`feed`, `market-brief`, `trending`, `economic-calendar`, `prices/[symbol]`) had no
      handler-level check and now call `getUserId()` and return 401 themselves.
      `/api/impact` stays public by design: aggregate counts for the landing page, no AI,
      no user data, rate-limited. Verified: every protected route 401s with prototype off.
- [x] **4. Lock cron routes.** DONE — the old `if (secret && …)` was FAIL-OPEN: with no
      `CRON_SECRET` set, every cron route was world-callable. Replaced across all 6 routes
      (not 4) with a shared fail-closed `requireCronAuth()`; middleware also no longer trusts
      the client-spoofable `x-vercel-cron` header. Verified: 401 on no-auth / wrong secret /
      spoofed header; 200 only with the real secret. **Founder: still set `CRON_SECRET` in
      Vercel** — until you do, cron routes reject everything (fail-closed, so this is safe).
- [x] **5. Scan git history for secrets.** DONE — all 50 commits, all branches. `.env` /
      `.env.local` were **never committed**; no vendor keys (sk-ant-, sk_live_, rzp_, AKIA,
      ghp_, whsec_, AIza…), no credentialed connection strings, no JWTs. **ONE REAL HIT:**
      a live-looking `CRON_SECRET` was committed in `.env.production.example` (commit
      `0c6a5ef`) — value `779a9dc6…cb2970`. It is compromised forever; the file now holds a
      placeholder. **Never reuse that value.** `.gitignore` hardened to a catch-all
      (`.env`, `.env.*`, `*.env`, examples excepted).
- [ ] **6. Production DB hygiene.** ⚠️ **FOUNDER ACTION.** The app ran open-to-internet in
      prototype mode, so existing rows are untrusted: export-then-delete everything owned by
      `user_v1_prototype`, and skim JournalEntry / FeedEvent text for injected content.
      *(Code half is done: confirmed NOTHING renders user or AI text via
      `dangerouslySetInnerHTML` — there are zero occurrences in the codebase.)*
- [x] **7. Pusher channels → private.** DONE — `copilot-{tradeId}` was a PUBLIC, enumerable
      channel: any client could stream another trader's live position. Now
      `private-copilot-{tradeId}` + new `/api/pusher/auth` that signs the subscription only
      when the session user OWNS that trade; any other channel name is denied.
      *(Note: `PUSHER_*` in `.env.local` are fake placeholders — Pusher is not actually live
      yet, contrary to the old STATUS.md. This code is what makes it safe to switch on.)*
- [x] **8. Webhook signature verification.** DONE/VERIFIED — Clerk verifies the svix
      signature (`svix-id`/`svix-timestamp`/`svix-signature`) and now returns 503 instead of
      an unhandled throw when `CLERK_WEBHOOK_SECRET` is absent (never processes unsigned).
      Razorpay verifies its HMAC and no longer 500s on a length-mismatched signature.
- [ ] **9. Spend protection.** ⚠️ **PARTIALLY DONE — provider caps are FOUNDER ACTION.**
      Code: the global daily AI budget (`AI_DAILY_CALL_BUDGET`, default 5000) no longer fails
      OPEN when Redis errors, and the no-Redis stub now COUNTS instead of always returning 1
      (it had been silently disabling the circuit breaker AND every Redis-backed daily limit).
      Founder: set provider-side spend limits (Anthropic console, Azure budget alert), a
      Vercel spend alert, and a Neon autoscale ceiling. **Also: `UPSTASH_*` in `.env.local`
      are fake placeholders — set real ones so limits are shared across instances.**
- [x] **10. Rate limiting correctness.** DONE — added per-USER, handler-level limits on the
      AI-spend endpoints (`/api/assistant/message` 20/min, `/api/journal` POST 10/min,
      `/api/research/[symbol]` 10/min) so they hold even if middleware is bypassed. Backed by
      Redis with an in-memory fallback, so a Redis outage cannot fail open. Verified: 429s at
      the limit. Middleware keeps its IP-keyed limit as the outer layer.
- [ ] **11. Demo/dev surfaces off in prod.** OPEN — still to audit ("Demo TILT" button, seed
      endpoints). Lower risk now that every route enforces auth in-handler, but not verified.
- [x] **12. Dependency + config audit.** DONE — **found and fixed a CRITICAL**:
      `@clerk/nextjs` 5.2.4 had a middleware-based **route-protection bypass** (fixed in
      5.7.6; upgraded). `pnpm audit --prod` is now 0 critical. No secret ships client-side
      (only `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `NEXT_PUBLIC_PUSHER_KEY|CLUSTER`, all
      public by design); no route returns an env value, raw error, or stack trace; browser
      source maps off. CSP added **report-only** + `frame-ancestors 'none'`; promote to
      enforcing after a week of clean reports. Node pinned to 20.x/22.x.
      **RESIDUAL:** 14 open `next` advisories (DoS / SSRF / cache-poisoning) whose fixes ship
      **only in 15.x** — unreachable from the 14.2 line. The Next 15 migration is a separate
      task; the Pages-Router middleware-bypass advisory does not apply (this is App Router).
- [ ] **13. Input validation.** OPEN — Zod schemas on every write route (journal, positions,
      watchlist, profile, billing): length caps on free-text (journal ≤ 5,000 chars), enum
      checks, number ranges. Reject > schema, never truncate silently. *(Journal already caps
      at 10,000 chars; the rest is unvalidated.)*

---

## P1 — TRUTH ON THE PUBLIC SURFACE (1 hour; credibility with exactly your target firms)

- [ ] **1. Model claims match reality.** Landing page + hackathon doc advertise Claude 3.5
      (3 agents), Grok, Perplexity — all three keys are EMPTY and everything runs on GitHub
      Models GPT-4o. Either wire the keys (see P2) BEFORE launch, or reword to:
      "multi-provider routing (Claude, Grok, Perplexity, GPT-4o) with automatic fallback —
      currently serving on Azure/GitHub GPT-4o." Pick one; shipping the mismatch is the
      same overclaim we stripped from the Deutsche Bank letter, but public.
- [ ] **2. Fix the units bug:** "₹74Cr Active Indian NSE/BSE traders" → "7.4 crore traders"
      (74M = 7.4 Cr; the ₹ turns people into currency). A Zerodha interviewer catches this
      in four seconds.
- [ ] **3. Dates:** footer © 2025 → 2026; hackathon year label consistent.
- [ ] **4. Hero stat scope:** SEBI's number is F&O-specific; the hero generalizes it to all
      traders "in year one." Match the hero to the (already correct) footer disclaimer.
- [ ] **5. Agent-count honesty in docs:** "13 agents" counts Yahoo Finance, a retriever, and
      Content Safety. Defensible framing: "a fan-out/fan-in pipeline of ~9 specialized model
      roles + 1 tool-calling assistant (9 tools) + consensus synthesis." Still impressive,
      and it survives "show me the logs."
- [ ] **6. Pricing page honesty:** the ₹499 Upgrade button currently leads to a 503 (Razorpay
      unconfigured). Until P2 payments is done, label PRO "coming soon" or hide the button —
      a paid CTA that errors is worse than no CTA.
- [ ] **7. Verify deployed AITransparencyBadge** shows real `_model` per response (fixed in
      code — confirm it's the deployed build).

---

## P2 — FEATURE COMPLETION ("all features" actually working)

### Payments (Razorpay) — the biggest missing feature
- [ ] Create Razorpay account → TEST keys → `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` in env.
- [ ] Order creation flow (`/api/billing/subscribe`): create order server-side, open Checkout
      client-side, NEVER trust client-reported payment status.
- [ ] Webhook `/api/webhooks/razorpay`: verify `x-razorpay-signature` (HMAC) → update
      subscription state. States: `active / past_due / cancelled / expired`; plan gating
      already enforced at data layer (keep it there).
- [ ] Downgrade path: PRO → FREE keeps data, re-gates features; no data deletion on downgrade.
- [ ] **Razorpay activation requires site pages** (they check): Terms, Privacy Policy,
      Refund/Cancellation Policy, Contact, visible Pricing. Build them in P4 — payments
      cannot go live without them.
- [ ] Test-mode end-to-end: subscribe → webhook → PRO features unlock → cancel → re-gate.
- [ ] Business items (talk to a CA — not optional once money moves): GST on SaaS
      subscriptions, invoicing, and whether to bill as individual or register an entity.

### AI providers (turns the public claims true + big quality jump)
- [ ] `ANTHROPIC_API_KEY` (with console spend limit) → activates the 9-tool assistant,
      Claude directive/journal/research synthesis. Highest quality-per-minute change in the app.
- [ ] `REGIME_SERVICE_URL` → deploy the Python HMM service (Railway/Render/Fly free tier),
      add `/health`, point the env var at it. Heuristic fallback already exists — keep it,
      and keep the source label honest in the UI (already built).
- [ ] `PERPLEXITY_API_KEY` (cited news) and `GROK_API_KEY` (social) — wire OR keep the P1
      reworded claims. Don't launch the old claims with empty keys.
- [ ] `FMP_API_KEY` for the economic calendar, or hide the tab.

### Product gaps
- [ ] Notifications: honest "coming soon" state already shipped — that is launch-acceptable.
      If building minimal: email digest via Resend (cheap, no push infra). Do NOT gate launch
      on push notifications.
- [ ] WhatsApp share: real deep link (`wa.me/?text=` with event summary) on desktop, Web
      Share API on mobile (per DESIGN.md §8).
- [ ] Clerk webhook → user provisioning (row created on signup, FREE plan default) and full
      cascade delete on user deletion (verify with a test account).
- [ ] Seed-data removal: TraderModel currently calibrated from 30 seeded trades — real users
      must start at `calibrated: false` with the progress card (the honest empty state is
      already designed).

---

## P3 — RELIABILITY & OBSERVABILITY (before real users, ~2–3 hours)

- [ ] Sentry (client + server + edge) with release tagging; alert on new error types.
- [ ] `/api/health` route (DB ping + Redis ping + provider reachability booleans) + external
      uptime monitor (UptimeRobot/BetterStack) on `/` and `/api/health`.
- [ ] Neon: confirm PITR/branch backups on; do one restore drill to a branch (a backup you
      have never restored is a hope, not a backup).
- [ ] Cost alerts everywhere money can leak: Vercel, Azure, Anthropic, Upstash, Neon, Pusher.
- [ ] Cron idempotency: news ingestion dedupes on external article id (no duplicate FeedEvents
      when a cron retries); cleanup job bounded (LIMIT per run).
- [ ] Vercel Analytics + Lighthouse CI on deploys (DESIGN.md §10 requirement) — budgets from
      DESIGN.md §5.2/§13 as the pass bar.
- [ ] Graceful-degradation drill: unset the AI key in a preview deploy → every AI surface
      shows its degraded state (never a blank card or 500).
- [ ] 10-minute load sanity with k6 on `/api/feed` and one research query — you're looking
      for N+1 queries and unbounded AI fan-out, not big numbers.

---

## P4 — LEGAL & COMPLIANCE (India; before charging a single rupee)

- [ ] **Pages:** Terms of Service, Privacy Policy, Refund/Cancellation Policy, Contact —
      required by Razorpay activation AND by DPDP basics. Footer-linked.
- [ ] **DPDP Act 2023 essentials:** consent language for processing journal text (behavioral
      data is sensitive — say plainly what's analyzed and stored), in-app "Delete my account"
      (cascade delete already exists — expose it), grievance/contact email, data-retention
      statement.
- [ ] **SEBI positioning — take seriously:** the educational framing + disclaimer are the
      right side of the line. Two sharpenings before charging money:
      (a) verdict labels like `EXIT_NOW` on a user's REAL position, sold at ₹499/mo, drift
      toward personalized investment advice — add an inline per-verdict disclaimer and
      consider condition-style labels ("conditions deteriorating") over imperative ones;
      (b) never let any AI surface emit "buy/sell X now" phrasing — add it to the system
      prompts' hard rules. Then get one hour with a lawyer/CA before monetization. (I'm
      neither — this flags the question, it doesn't answer it.)
- [ ] Keep the existing footer disclaimer; mirror its precision in the hero (P1.4).
- [ ] Cookie/analytics disclosure line if analytics added (P3).

---

## P5 — LAUNCH POLISH (improves launch, doesn't gate it)

- [ ] The three DESIGN.md items only (agreed priority): tokens in `globals.css` →
      skeleton-first + streamed AI tokens → ⌘K palette. Everything else in DESIGN.md waits.
- [ ] Custom domain: connect `tradeguard.app` (already in the footer) — `*-khaki.vercel.app`
      reads as unfinished to recruiters and users alike.
- [ ] SEO/meta: OG image (the live-feed hero as a static frame), title/description per page,
      favicon, `sitemap.xml`, `robots.txt`, custom 404.
- [ ] Strip `console.log`s from client bundles; `pnpm build` warnings to zero.
- [ ] Empty states per DESIGN.md §7.5 and the first-60-seconds onboarding (§14) — these two
      are the highest-leverage polish for real users.

---

## LAUNCH-DAY RUNBOOK

1. Code freeze on `main`; all P0–P4 boxes above checked.
2. Preview deploy with production env (minus live payment keys) → run the smoke list:
   - unauthenticated `/api/positions` → 401
   - signup → FREE user provisioned → journal write → AI reflection renders with model badge
   - research query on `NVDA` → streamed synthesis, citations render
   - copilot session on a paper position → 6 perspectives + consensus < 10s
   - cron route without secret → 401; with secret → 200
   - Razorpay TEST subscribe → webhook → PRO unlock → cancel → re-gate
   - kill the AI key in preview → degraded badges, no blank screens
3. Promote to production; verify the same list against the live domain.
4. Watch for 24h: Sentry stream, Vercel logs, spend dashboards, uptime monitor.
5. Only then: announce (LinkedIn post + hackathon channels).

## SUGGESTED SCHEDULE (MSOC stays priority one)

| When | Work | Time |
|------|------|------|
| Today | P0 items 1–6 | 2–3 h |
| Tomorrow evening | P0 items 7–13 + all of P1 | 2 h |
| Weekend | P2 payments + AI keys + regime deploy | 4–6 h |
| Next week, evenings | P3 + P4 pages (+ CA/lawyer hour booked) | 3–4 h |
| Following weekend | P5 + runbook + launch | 3–4 h |

Total ≈ 15–19 focused hours, none of it colliding with MSOC daytime work. The PRL Stage 0
session fits in parallel because it's a different kind of energy (fresh build vs hardening) —
but if one must slip a week, slip PRL; TradeGuard has live exposure today, PRL does not.

---

**The one-line standard for every box above:** the Live-vs-Mock report proved you can audit
yourself honestly — launch is just making the public surface pass the same audit.
# TRADEGUARD AI — LAUNCH READINESS CHECKLIST
### Everything to correct and secure before launching all features
*Work top to bottom — tiers are ordered by blast radius.
Evidence basis: Live-vs-Mock report (2026-06-22), DESIGN.md, hackathon doc, live-site fetch,
and `package.json` on main (next 14.2.5 confirmed).*

**Definition of launch-ready:** every P0–P4 box checked. P5 improves the launch; it does not
gate it. If a box cannot be checked, the feature it protects ships disabled — never half-secured.

---

## P0 — SECURITY (do today; the URL is already public)

- [ ] **1. Patch CVE-2025-29927 (middleware auth bypass).** `next@14.2.5` is vulnerable —
      a crafted `x-middleware-subrequest` header skips middleware entirely, and middleware is
      where rate limiting + auth gating live. Upgrade to latest 14.2.x (≥14.2.25):
      `pnpm add next@14.2` → build → deploy. *(Next 15 migration is a later, separate task —
      don't couple it to a security patch.)*
- [ ] **2. Turn real auth on.** Vercel → Project → Env: set `CLERK_SECRET_KEY`,
      `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`; DELETE `ALLOW_PROTOTYPE_USER`. Redeploy.
      Verify: `curl -s -o /dev/null -w "%{http_code}" https://<app>/api/positions` → `401`.
- [ ] **3. Auth inside handlers, not only middleware.** Every route in `app/api/**/route.ts`
      must call `getUserId()` and return 401 itself. Middleware is a convenience layer, not
      the boundary (see item 1 for why). Spot-audit all 21 routes; add a failing test for one
      unauthenticated write route to lock the pattern in CI.
- [ ] **4. Lock cron routes.** Set `CRON_SECRET` in Vercel; confirm all 4 cron routes return
      401 without the header (auth logic was already fixed from `!secret ||` to `secret &&` —
      it only works if the secret exists in prod).
- [ ] **5. Scan git history for secrets (public repo).**
      `git log --all --oneline -- .env .env.local` and `npx trufflehog git file://.`
      ANY historical hit → rotate ALL of: Neon connection string, Upstash URL/token, Pusher
      app secret, Azure OpenAI / Search / Content Safety keys, GitHub Models token, Clerk
      keys. Rotation is done in each provider console, then Vercel env, then redeploy.
- [ ] **6. Production DB hygiene.** The app ran open-to-internet in prototype mode: treat
      existing data as untrusted. Delete/export-then-delete all rows owned by
      `user_v1_prototype`; scan JournalEntry / FeedEvent text for injected content; confirm
      NOTHING renders user/AI text via `dangerouslySetInnerHTML` (if markdown is rendered,
      sanitize with rehype-sanitize).
- [ ] **7. Pusher channels → private.** `copilot-{positionId}` is enumerable; today any
      client can subscribe to any trader's live position feed. Rename to
      `private-copilot-{positionId}`, add `/api/pusher/auth` that verifies the session user
      owns the position, switch client to authEndpoint. Verify with a second account.
- [ ] **8. Webhook signature verification.** Clerk webhook: verify svix headers
      (`svix-id`, `svix-timestamp`, `svix-signature`) before processing. (Razorpay webhook
      signature check lands with P2 payments.)
- [ ] **9. Spend protection.** Per-user daily AI budget already exists in Upstash — set the
      cap explicitly + add a GLOBAL daily cap env (`AI_GLOBAL_DAILY_BUDGET`) that returns 429
      "AI temporarily limited" when hit. Set provider-side spend limits: Anthropic console,
      Azure budget alert. Vercel spend alert on. Neon compute autoscale ceiling set.
- [ ] **10. Rate limiting correctness behind Vercel's proxy.** Key by `userId` after auth
      (IP-keyed limits behind a proxy punish shared NATs and are spoofable via forwarded
      headers). Unauthenticated routes: first hop of `x-forwarded-for` only.
- [ ] **11. Demo/dev surfaces off in prod.** "Demo TILT" button, any seed/reset endpoints,
      verbose error responses → behind `process.env.NODE_ENV !== 'production'` or a
      `DEMO_MODE` flag that prod never sets. Confirm none visible on the live URL.
- [ ] **12. Dependency + config audit.** `pnpm audit --prod` and fix criticals; bump Clerk /
      Prisma / pusher-js to latest minors; `grep -R "NEXT_PUBLIC_" .env* src/` — confirm no
      secret ever ships client-side; source maps off in prod build; check
      https://securityheaders.com score, add a Content-Security-Policy (start `report-only`).
- [ ] **13. Input validation.** Zod schemas on every write route (journal, positions,
      watchlist, profile, billing at minimum): length caps on free-text (journal ≤ 5,000
      chars), enum checks, number ranges. Reject > schema, never truncate silently.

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
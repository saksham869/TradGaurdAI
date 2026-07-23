# TRADEGUARD AI — DESIGN.md
## Frontend Design System & Architecture
### "A terminal a trader never wants to close."

---

## 1. THE THESIS

Every retail trading app looks the same: blue accents, generic dashboard cards,
Inter font, rounded corners on everything. It feels like a banking app pretending
to be exciting. Traders open it once, get bored, go back to a chart on
TradingView and a chat on Telegram.

**TradeGuard must feel like the opposite of a banking app.**

The reference point is not Zerodha Kite or Groww. The reference point is a
**Bloomberg Terminal that a 22-year-old actually wants to look at** — dense,
fast, dark, slightly intimidating in the best way, alive with motion that
means something. The kind of interface where numbers updating in real time
feels like a heartbeat, not a loading spinner.

If a trader opens TradeGuard and feels nothing — we failed regardless of
whether the AI analysis was correct. The product wins or dies on **feel**,
not just function.

---

## 2. WHY TRADERS GET BORED OF APPS — AND THE FIX

Diagnosed from real trader behavior (not guessed):

| Why apps get abandoned | TradeGuard's structural fix |
|---|---|
| Static dashboards — nothing moves unless you refresh | Every screen has at least one live, ambient motion at all times — a price tick, a streaming feed item, a pulsing regime badge |
| Generic SaaS look — feels like a CRM, not a trading desk | Terminal aesthetic: monospace numbers, dense information, dark surface hierarchy |
| Slow perceived performance — spinners everywhere | Skeleton-first rendering, optimistic UI, sub-100ms perceived response on every click |
| No personality — could be any fintech app | One signature visual element per major screen (see Section 6) |
| Predictable, same every day | The Mind Engine Directive changes daily — the app itself has new content every morning, like checking a phone for the first time |
| Punishing on mobile | Mobile is a first-class citizen, not an afterthought — same density, same speed, thumb-first interaction |

---

## 3. TOKEN SYSTEM

### 3.1 Color — Named, Not Generic

```css
:root {
  /* Surfaces — 5-step depth system, not flat */
  --void:         #050608;   /* page background, almost black */
  --surface-0:    #0a0d12;   /* base panel */
  --surface-1:    #10141b;   /* card */
  --surface-2:    #161b24;   /* elevated card / modal */
  --surface-3:    #1c222d;   /* hover state / active element */

  /* Borders — never pure white, always tinted */
  --border-faint: rgba(255,255,255,0.06);
  --border-soft:  rgba(255,255,255,0.10);
  --border-active:#e8b339;

  /* Text — warm white, not cold gray */
  --ink-100:      #f0ede4;   /* primary text — warm off-white */
  --ink-70:       #a8a39a;   /* secondary text */
  --ink-45:       #6b665e;   /* muted / labels */
  --ink-25:       #3d3a35;   /* disabled / ghost */

  /* Signal — the only saturated colors in the system */
  --amber:        #e8b339;   /* brand, focus, CTA, the Mind Engine */
  --amber-dim:     rgba(232,179,57,0.12);
  --bull:         #34d399;   /* gains, BULLISH, FAVORABLE */
  --bull-dim:     rgba(52,211,153,0.10);
  --bear:         #f25555;   /* losses, BEARISH, STRONG_AVOID */
  --bear-dim:     rgba(242,85,85,0.10);
  --signal-purple:#a78bfa;   /* CRISIS regime, TILT, rare/critical */
  --signal-cyan:  #38bdf8;   /* informational, links, secondary data */

  /* Gradients used ONLY for the signature elements (Section 6) — never backgrounds */
  --grad-amber:   linear-gradient(135deg, #e8b339 0%, #c9851f 100%);
  --grad-crisis:  linear-gradient(135deg, #a78bfa 0%, #6d28d9 100%);
}
```

**Rule:** Saturated color is a signal, not decoration. If a number is neither
gaining, losing, nor the brand accent, it stays `--ink-100` or `--ink-70`.
A screen with 12 different colored badges fighting for attention is the
single fastest way to look like a templated dashboard.

### 3.2 Typography — Three Roles, Zero Generic Defaults

```css
--font-display: 'Fraktion Mono', 'Berkeley Mono', 'JetBrains Mono', monospace;
  /* Headlines, the Directive headline, hero numbers. A mono display face
     is the signature choice — it says "terminal," not "SaaS app." */

--font-body:    'Inter', -apple-system, sans-serif;
  /* All prose: analysis text, journal entries, descriptions.
     Inter is fine here — it should feel invisible, not decorative. */

--font-data:    'JetBrains Mono', 'IBM Plex Mono', monospace;
  /* EVERY number on the entire platform — prices, percentages, R-multiples,
     win rates, sample sizes, timestamps. No exceptions. Tabular figures on. */
```

```css
/* Type scale — major third (1.25), anchored at 15px base for data density */
--text-2xs: 11px;  /* sample sizes, micro-labels: "(n=31)" */
--text-xs:  12px;  /* badges, eyebrows, timestamps */
--text-sm:  13px;  /* secondary body, table cells */
--text-base:15px;  /* primary body, default */
--text-lg:  18px;  /* card titles, sub-headlines */
--text-xl:  24px;  /* section headers */
--text-2xl: 34px;  /* the big number — P&L, win rate headline */
--text-3xl: 48px;  /* hero numbers only — Directive headline, landing page */

font-feature-settings: "tnum" 1, "zero" 1;  /* tabular nums + slashed zero, always */
```

**Why a mono display face:** every fintech competitor uses a geometric sans
for headlines (Groww: Circular, Zerodha: similar). A mono headline font is
the single highest-leverage typographic choice available — it instantly
reads as "instrument panel," reinforces the terminal thesis, and costs
nothing in legibility at the sizes we use it.

### 3.3 Spacing & Density

```css
--space-1: 4px;   --space-2: 8px;   --space-3: 12px;
--space-4: 16px;  --space-5: 20px;  --space-6: 24px;
--space-8: 32px;  --space-10: 40px; --space-12: 48px;

--radius-sm: 6px;   /* inputs, small badges */
--radius-md: 10px;  /* cards */
--radius-lg: 14px;  /* modals, the Directive card */
--radius-full: 999px; /* pills, avatars, status dots only */
```

**Density rule:** Default to tighter spacing than instinct suggests. A
trader's eye is trained on dense terminals (Bloomberg, ToS, Zerodha Kite Pro).
Generous whitespace reads as "consumer app for beginners," which undermines
trust. Pack information; use spacing only to group, never to decorate.

---

## 4. LAYOUT CONCEPT

```
┌─────────────────────────────────────────────────────────────┐
│ ▲ TRADEGUARD   ⌘K search   [CHOP·74%]  [streak·12d]    [👤] │ ← persistent, dense, always live
├──────┬──────────────────────────────────────────────────────┤
│      │                                                       │
│ Feed │  MAIN CONTENT                                         │
│ Resh │  — never more than 1 click from any other screen      │
│ Jrnl │  — sidebar collapses to icon-rail on tablet,           │
│ Mind │    becomes bottom tab bar on mobile                   │
│ Trds │                                                       │
│ Wtch │                                                       │
│      │                                                       │
└──────┴──────────────────────────────────────────────────────┘
```

**Desktop:** Icon + label rail, 220px, collapsible to 64px icon-only.
**Tablet (768–1024px):** Icon-only rail, labels on hover/tooltip.
**Mobile (<768px):** Bottom tab bar, 5 primary destinations, thumb-zone height (64px).

The top bar is never static — the regime badge pulses subtly when data
refreshes, the streak counter has a flame micro-animation on increment,
search is `⌘K` summonable from anywhere (Section 7.4).

---

## 5. THE FEEL: MOTION, PERFORMANCE, SOUND

This section is the actual answer to "smooth, no lag, exciting." Concrete,
implementable rules — not vibes.

### 5.1 The 3 Motion Laws

**Law 1 — Nothing static is allowed on a primary screen.**
Every screen the trader spends real time in (`/feed`, `/copilot`, `/mind`)
must have at least one element with continuous, purposeful motion:
- Feed: new cards slide in from top with a 280ms cubic-bezier(0.16,1,0.3,1)
  ease (the "snap" curve — fast start, soft landing). A subtle 1px amber
  underline sweeps left-to-right on the newest card for 1.2s, then fades.
- Copilot: each of the 6 perspective cards has a 2px gradient border that
  slowly rotates (12s loop, `conic-gradient`) WHILE analysis is loading,
  then snaps to a solid colored border (bull/bear/amber) on completion —
  this single detail communicates "live system thinking" better than any
  spinner.
- Watchlist: price digits use a FLIP animation (old digit slides up/out,
  new digit slides in) on every tick — never a flat re-render. Green flash
  background (120ms, fades to transparent) on price increase, red on decrease.

**Law 2 — Every interactive element responds within 1 frame (16ms), even
before the server responds.**
This is non-negotiable for the "smooth" feeling:
- Button clicks: immediate scale(0.97) + brightness bump on `:active`,
  before any network call resolves.
- Form submits: optimistic UI — a journal entry appears in the history
  list INSTANTLY with a subtle pulse/shimmer overlay, server response
  swaps in the real AI response when it arrives (typically 2-4s later).
  The trader never stares at a blank screen waiting.
- Tab/filter switches: content cross-fades (150ms) using CSS view
  transitions where supported; never a hard cut or a loading spinner
  for client-side filtering.

**Law 3 — Loading states are designed content, not afterthoughts.**
- Skeleton screens match the EXACT shape of the real content (same card
  dimensions, same number of lines) — never a generic spinner in the
  center of a blank card.
- AI-generating states use a specific signature animation: 3 dots that
  pulse in sequence with amber color, OR for longer waits (Mind Directive,
  Copilot consensus) a thin amber progress bar that moves with a
  non-linear "thinking" easing (fast-slow-fast) rather than linear —
  linear progress bars read as fake/decorative; non-linear reads as real
  computation happening.
- NEVER show a blank white/dark screen for more than 100ms. If data isn't
  ready, show the skeleton immediately on route change.

### 5.2 Performance Budget (the technical half of "no lag")

```
Largest Contentful Paint:    < 1.2s  (feed/research first card visible)
Interaction to Next Paint:   < 100ms (every click, every keystroke)
Cumulative Layout Shift:      < 0.05  (skeletons must match real dimensions
                                       EXACTLY — this is the #1 cause of
                                       "janky" feeling apps)
Time to Interactive (mobile): < 2.5s on 4G
```

**Implementation rules that make this achievable:**
- Server Components by default for all static page shells; Client
  Components only for interactive islands (price tickers, forms, modals).
- Stream AI responses where the provider supports it (Claude/GPT streaming)
  — render tokens as they arrive in Research panels and Journal responses,
  never wait for the full response. This single change is the highest-
  leverage "feels fast" lever available, since AI calls are the slowest
  part of every page.
- Virtualize the Feed and Journal history lists beyond 30 items
  (`@tanstack/react-virtual`) — infinite unvirtualized DOM is the most
  common cause of scroll jank on a content-dense app like this.
- Every TanStack Query call gets `staleTime` tuned per data type (prices:
  5s, AI analysis: cache per existing Redis TTLs, regime: 6h) — never
  refetch-on-window-focus for expensive AI calls.
- Framer Motion `layout` animations ONLY on elements that actually
  reflow (filter changes, list reordering) — never wrap static content
  in motion components, it costs paint for nothing.
- Reduced motion respected via `prefers-reduced-motion` — all the above
  motion degrades to instant opacity cross-fades, no exceptions, no
  accessibility shortcuts skipped.

### 5.3 The "Never Bored" Mechanism

Boredom in a daily-use app comes from **zero variance**. The fix:

1. **The Mind Engine Directive changes every single morning** — different
   headline, different numbers, different one-rule. This is structurally
   guaranteed by the product (Section 1) but the FRONTEND must make this
   feel like an event: the Directive card has a subtle "new" glow/pulse
   the first time it's seen each day, and a satisfying "Got it" dismiss
   animation (card collapses upward with a soft spring, not just disappears).

2. **Micro-variance in copy.** AI-generated text (journal responses, feed
   analysis) is never templated boilerplate — it genuinely differs day to
   day because it's reading new data. The UI should not flatten this by
   wrapping every response in the identical static frame — vary card accent
   color by the AI's actual sentiment/emotion output, not just the badge.

3. **A small number of delightful, rare moments** — reserved, not spammed:
   - Hitting a new journal streak milestone (7, 30, 100 days): a brief
     full-card amber shimmer + flame icon scale-pop, once, not repeated.
   - First time TraderModel becomes `calibrated: true`: a one-time
     celebratory state transition on `/mind` — the CALIBRATING progress
     card morphs (shared layout animation) into the real TraderModelCard.
   - Tilt Intervention modal (already specced): the ONE moment of maximum
     visual weight in the entire app — full black overlay, slow 800ms
     fade-in, the trader's own loss number rendered extra large in
     `--bear`. This should feel different from everything else because
     it IS different — the most important moment in the product.

---

## 6. SIGNATURE ELEMENTS — ONE PER MAJOR SCREEN

Per the design skill's restraint principle: spend boldness in one place per
screen, keep everything else disciplined.

| Screen | Signature element |
|---|---|
| **/feed** | The regime badge in the header is not a static pill — it's a small live waveform/sparkline (last 30 days of regime states as a colored micro-timeline, ~80px wide) that the trader learns to read at a glance, like a heartbeat monitor |
| **/research** | The Recommendation Banner at the bottom isn't a flat colored bar — it's rendered with a subtle animated gradient mesh in the signal color (bull/bear/amber) that very slowly drifts, like light through water. Communicates "synthesized from many sources" visually |
| **/journal** | The streak flame is a custom SVG with a real flicker animation (not a static emoji/icon) — amplitude and color temperature increase with streak length (day 3: small orange flame, day 30: taller, hotter near-white-amber flame) |
| **/copilot** | The 6 perspective cards arranged around a center Consensus card — connected by thin animated lines that pulse with data flow direction when a perspective updates, visually reinforcing "6 agents reporting to one brain" |
| **/mind** | The Directive card's headline renders with a typewriter-cadence reveal (not instant, not letter-by-letter slow — fast word-chunks, ~40ms/word) the FIRST time it's seen each day only, conveying "this was just generated for you" |
| **Tilt Intervention** | (see 5.3) — the one moment of maximum gravity in the product |
| **Landing page** | Hero is a live, anonymized, real-time simulation of the Feed — actual ticker symbols with realistic (not real) price action and a sample AI analysis typing out, so a visitor sees the product DOING something in the first 2 seconds, never a static screenshot |

---

## 7. COMPONENT PATTERNS

### 7.1 Cards
```
Base:    surface-1, border-faint, radius-md, padding 16-20px
Hover:   surface-2, border-soft, translateY(-1px), 
         transition 150ms cubic-bezier(0.16,1,0.3,1)
Active/
Selected: border-active (amber), subtle amber-dim background wash
```
Never use a drop-shadow for elevation — use the surface-step system
(surface-0 → surface-3) plus border brightness. Shadows on a dark UI read
as muddy; layered surface tones read as precise.

### 7.2 Data Display — The Core Discipline
- Every number: `--font-data`, tabular figures, right-aligned in tables.
- Every percentage/score: paired with sample size in `--ink-45`,
  `--text-2xs`, e.g. `58% (n=31)` — this is a HONESTY requirement from the
  product spec, and visually it should never be possible to misread a
  calibrated stat as more confident than it is. Low sample sizes
  (n<10) render with reduced opacity (0.6) on the number itself.
- Price changes: always signed (`+2.3%` / `−1.8%`), always colored
  (bull/bear), the sign and color are redundant on purpose — never rely
  on color alone (accessibility).

### 7.3 Buttons
```
Primary:   solid --amber bg, --void text, radius-sm, 
           font-data for any numeric label
Secondary: 1px border-soft, transparent bg, --ink-100 text
Ghost:     no border, --ink-70 text, surface-1 on hover
Danger:    1px --bear border, --bear text, --bear-dim bg on hover

All buttons: scale(0.97) + brightness(1.1) on :active, 
             16ms transition, no exceptions (Law 2, Section 5.1)
```

### 7.4 Command Palette (⌘K) — Required, Not Optional

A trader's #1 frustration noted in your own feedback was missing search.
The fix is not just adding search bars per-page (already speced) — it's
a global command palette:
- `⌘K` / `Ctrl+K` from anywhere opens a centered modal
- Fuzzy search across: ticker symbols (jump to /research), past journal
  entries (semantic, once embeddings exist), settings, "log a trade,"
  "write journal entry"
- This single component does more for "exciting to use" than any visual
  polish — power users (active traders) live inside command palettes
  (see: Linear, Raycast, Superhuman). It signals "built for someone who
  uses this constantly," which is exactly the addiction goal.

### 7.5 Empty States
Never a generic "No data" message. Every empty state is written in the
product's voice and gives one clear action:
- Empty watchlist: "Nothing tracked yet. Add a symbol — start with one
  you already hold." [+ Add Symbol]
- Empty journal: "Your first entry starts your streak. Takes 30 seconds."
- TraderModel not calibrated: the progress card IS the empty state —
  "12/20 trades logged. 6/10 journals. The Mind Engine is building your
  profile." with a visible progress bar, not just text.

---

## 8. MOBILE — FIRST CLASS, NOT RESPONSIVE AFTERTHOUGHT

- Bottom tab bar, 5 items max (Feed / Research / Journal / Mind / More),
  64px height, safe-area-inset respected.
- Touch targets minimum 44×44px, no exceptions, even in dense tables
  (use expandable rows instead of tiny tap zones).
- Copilot's 6-panel grid becomes a swipeable horizontal carousel on
  mobile (one perspective full-width at a time) with dot pagination —
  NOT a vertical stack of 6 full cards (too much scrolling, kills the
  "live system" feeling that the grid layout provides on desktop).
- Pull-to-refresh on Feed with a custom amber spinner matching the brand,
  not the OS default.
- Tilt Intervention modal: full-screen, no dismiss gesture (swipe-down-
  to-close must be DISABLED on this one modal specifically — the 60s
  lockout is a product requirement, not just a desktop pattern).
- WhatsApp share button uses the native Web Share API on mobile (richer,
  faster) and falls back to `wa.me` deep link only on desktop.

---

## 9. WHAT NEVER APPEARS (Explicit Anti-Patterns)

To keep the system disciplined, these are banned outright:
- ❌ Drop shadows for card elevation (use surface steps)
- ❌ Pure black (#000) or pure white (#FFF) anywhere — always the warm
  void/ink tones from Section 3.1
- ❌ Rounded-full buttons/cards beyond pills and avatars (radius-full
  reserved for status dots and the streak flame badge only)
- ❌ Generic loading spinners (use shaped skeletons or the signature
  thinking-bar pattern)
- ❌ Numbered 01/02/03 section markers unless content is a genuine
  ordered sequence (per the design skill's explicit guidance)
- ❌ Stock fintech iconography (piggy banks, generic up-arrows in
  circles, handshake icons) — use Lucide's outline icon set exclusively,
  thin-stroke, consistent 1.5px weight
- ❌ Color used decoratively — every non-neutral color on screen must
  map to a real signal (bull/bear/amber/crisis/cyan), never "this card
  is purple because purple looks nice here"
- ❌ Cookie-cutter SaaS hero pattern (giant headline + subhead + two
  buttons + screenshot) on the landing page — the live feed simulation
  (Section 6) replaces this entirely

---

## 10. BUILD NOTES FOR THE AGENT

- Implement Section 3 (tokens) as CSS custom properties in `globals.css`
  FIRST, before touching any component — every subsequent file should
  reference `var(--token)`, never hardcoded hex values.
- Framer Motion variants for the Law 1/Law 2 motion patterns (Section 5.1)
  should live in a shared `lib/motion.ts` — `cardEnter`, `priceFlip`,
  `thinkingPulse`, `tiltModalReveal` — reused across components, not
  redefined per-file.
- Audit every existing card/panel component against Section 9's anti-
  pattern list during the next pass — specifically check for drop-shadows
  and generic spinners already in the codebase from the V1 sprint, since
  those were built fast under time pressure and likely violate this spec.
- Performance budget (5.2) should be measured with Vercel Analytics +
  Lighthouse CI on every deploy once traffic exists — not just trusted
  on faith.

---

## 11. THE LINEAR LESSON — DESIGNING AGAINST ENTROPY

Linear is the single best reference point for "an app power users never get
tired of," and the most important thing about Linear isn't its purple accent
or its minimalism — it's discipline over time. Linear's own team, describing
their 2026 refresh, put it exactly right: software rarely gets worse all at once — it contorts out of shape one useful feature at a time, and even when each decision makes sense in isolation, the product begins to feel crowded and inconsistent. They also noted something specific to header/toolbar drift: actions like sharing or copying a link stopped appearing in predictable places as the product grew.

This is the real risk for TradeGuard, built in a single sprint under time
pressure. Section 9 lists anti-patterns to avoid on day one. This section
is the defense against drift on day 90.

**The Decay Checklist — run this before every feature addition, not just at launch:**
1. Does this new action live where a trader would already expect it,
   based on where similar actions live elsewhere in the app? (Don't add
   a 4th place to "export data" because it was convenient for this one
   screen.)
2. Does this introduce a NEW visual pattern (a new card shape, a new
   badge style, a new button variant) when an EXISTING pattern from
   Section 7 would do the job? New patterns compound — each one a future
   maintainer has to learn and keep consistent.
3. If removed entirely, would 80% of users notice within a week? If not,
   it's a candidate for not shipping, regardless of how "nice to have"
   it seemed in planning.

**Practical mechanism:** maintain a `COMPONENT_INVENTORY.md` alongside this
file — one line per reusable pattern (card variant, button variant, badge
type), updated whenever Claude Code creates something new. Before adding a
component, grep this file first. Linear's own system favors a large number of well-defined modular components over a rigid grid — the lesson isn't "minimal," it's "every component
earns its place and is reused relentlessly rather than respun per-screen."

**The speed lesson, stated plainly:** Linear loads instantly, responds to every interaction in milliseconds, and built its reputation as a direct reaction to the sluggishness of legacy tools. That reputation is the entire reason
it's referenced here — TradeGuard's "no lag" requirement isn't a nice-to-have
polish item, it is THE differentiator against TradeZella, Edgewonk, and every
slow Indian fintech dashboard a trader has already abandoned once.

---

## 12. SOUND & HAPTICS — THE FOURTH SENSORY CHANNEL

Most fintech apps are silent and inert. A terminal that a trader keeps open
all day should use sound sparingly but deliberately — this is an underused
lever competitors don't touch, and it costs almost nothing to implement.

**Sound design rules:**
- **Default: OFF.** Sound is opt-in from Settings, never autoplay-on-first-
  visit. Respect that this is often used in offices/public spaces.
- When enabled, exactly 4 sounds exist, each under 200ms, soft and non-
  jarring (think Bloomberg Terminal's understated alert tones, not a
  game's reward chime):
  1. **Feed event arrives** (HIGH/CRITICAL impact only) — a single soft
     tick, like a teletype character.
  2. **Tilt Intervention triggers** — a distinct, slightly more present
     tone (still not alarming) — this is the one moment sound should
     command attention even if other sounds are muted, because the
     product's core promise depends on the trader noticing.
  3. **Journal streak milestone** — a brief warm chime, reserved for
     7/30/100-day marks only (Section 5.3) — never for daily entries.
  4. **Order/action confirmed** (trade logged, thesis created) — a soft
     confirming click, distinct from error states.
- NEVER a sound on every price tick, every routine page load, or every
  button click — that crosses from "alive" into "annoying" within minutes
  and is the fastest way to make a trader mute the tab forever.

**Haptics (mobile only):**
- Light haptic (`impactLight`) on: tab switches, successful form submits.
- Medium haptic on: Tilt Intervention appearing, journal streak milestone.
- NEVER haptic on routine scrolling or price updates — reserve haptic
  feedback for moments that are genuinely significant, same discipline
  as sound.

---

## 13. CONCRETE PERFORMANCE TARGETS BY SCREEN

Section 5.2 set platform-wide budgets. Here they're broken down per screen,
because "the app feels fast" is actually a sum of many specific promises:

| Screen | First meaningful content | Worst-case interaction lag |
|---|---|---|
| `/feed` on cold load | Skeleton → first 3 real cards: < 800ms | Filter tab switch: < 80ms (client-side, no refetch) |
| `/research` ticker search | Search → 3 skeleton panels: < 150ms | First AI token streamed: < 1.5s |
| `/journal` entry submit | Optimistic entry appears: < 16ms | Real AI response swaps in: typically 2–4s, never blocking the UI |
| `/copilot` position open | All 6 skeleton cards render: < 200ms | First perspective completes & renders: < 3s (parallel, not sequential) |
| `/mind` directive | Cached directive renders: < 300ms | Cold-generate (rare, only if missed cron): < 4s with visible thinking-bar |
| Price tick (any watchlist card) | N/A (ambient) | Visual update from WebSocket/poll receipt: < 50ms (no batching delay perceptible) |

**The non-negotiable rule beneath this table:** if any AI-dependent screen
cannot meet its target because the underlying model call is genuinely slow,
the fix is never "add a generic spinner and hope" — it's (a) stream tokens
so something is visibly happening within the budget even if the full
response isn't done, or (b) serve a cached/stale-while-revalidate version
instantly and silently refresh, never leave the screen looking idle.

---

## 14. THE FIRST 60 SECONDS — ONBOARDING AS A DESIGNED MOMENT

The existing build spec (T8) requires onboarding under 60 seconds
functionally. This section specifies how it should *feel*, because the
first impression is the single highest-leverage design surface in the
entire product — it decides whether a trader who clicked a WhatsApp link
becomes a daily user or closes the tab.

1. **No empty dashboard, ever, even for second 1.** The moment signup
   completes, the Feed is pre-populated with 2-3 real, live market events
   (not seed/fake data) for default popular symbols (NIFTY50 majors),
   already analyzed. A brand new trader should NEVER see a literal blank
   "no data yet" screen as their first impression of the product.
2. **The 3-step onboarding modal (add symbol → run research → write
   journal line) uses the SAME signature motion as the real features** —
   it is not a separate, cheaper-feeling "tutorial mode." Running the
   sample research query in onboarding should trigger the real skeleton
   → streaming AI response sequence from Section 5.1/5.2, so the
   trader's very first interaction already feels like the real, fast
   product, not a mockup of it.
3. **The very first journal entry gets an intentionally warm, specific
   AI response** — not generic. If genuinely insufficient data exists for
   a real behavioral read (which it will be, on entry #1), the response
   should say so honestly per the product's honesty rules, but frame it
   forward: "Not enough history yet to spot patterns — but I'm watching.
   Come back tomorrow." This is more compelling than a fake-sounding
   generic compliment, and it sets the correct expectation that the
   product gets smarter with use (Section 5.3's core promise).

---

## THE ONE-SENTENCE TEST

Before shipping any new screen, ask: **"Does this look like it was built
by someone who trades, for someone who trades — or does it look like a
template with finance words in it?"**

If the honest answer is the second one, it does not ship.

And once a week, ask the Linear question: **"What got added this week that
nobody would notice if we removed it?"** Remove it.

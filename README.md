<div align="center">

<img src="./public/brand/og-banner.png" alt="TripSplit — Collaborative Multi-Stop Trip Planner & Expense Splitter" width="100%" />

<br />

<img src="./public/brand/logo-icon.png" alt="TripSplit Icon" width="56" />

# TripSplit

**Collaborative multi-stop group trip planner & deterministic expense settlement ledger.**

[![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?style=flat-square&logo=nextdotjs)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3-149ECA?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20Realtime-3ECF8E?style=flat-square&logo=supabase)](https://supabase.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?style=flat-square&logo=tailwindcss)](https://tailwindcss.com/)
[![Leaflet](https://img.shields.io/badge/Leaflet-1.9-199900?style=flat-square&logo=leaflet)](https://leafletjs.com/)

[Overview](#overview) · [Core Features](#core-features) · [Extra Features](#extra-features-implemented) · [Settlement & Late-Joiner Logic](#how-late-joiner-early-leaver--settlement-logic-works) · [Screenshots & Artwork](#screenshots--brand-artwork) · [Local Setup](#local-setup)

</div>

---

## Overview

**TripSplit** replaces scattered group chats, notes apps, and end-of-trip spreadsheets with a shared **"Edition '74" expedition ledger** designed for multi-user group travel. Groups can plan evolving multi-stop itineraries, record mid-trip arrivals and early departures, split shared or fixed costs fairly with zero rounding drift, scrub day-by-day historical balances, and settle up in the minimum number of transfers.

Built for the **GDG IIT Patna × Hack2Skill TripSplit** challenge, all monetary arithmetic runs in **strictly deterministic integer-paise logic** ([`src/lib/settlement.ts`](./src/lib/settlement.ts) and PostgreSQL RPCs in [`supabase/schema.sql`](./supabase/schema.sql))—never LLM output. Optional AI travel guidance falls back seamlessly to a curated **Offline Atlas** if API quotas or network connections fail.

> **Try immediately with zero sign-up:** Visit **`/demo`** to explore an interactive, resettable **Rajasthan Trip** featuring live mid-trip joins (`Neha` joining at **Ajmer** on Day 4) and early exits (`Riya` departing at **Pushkar** on Day 5).

---

## Core Features

### 1. Trip & Group Management (`/dashboard`, `/trip/[id]`)
- **Create Trips:** Set trip name, origin, destination, travel dates, and base currency (`INR`, `USD`, `EUR`, `GBP`, `JPY`, `AED`, `THB`, `SGD`).
- **Shareable Invites & Join Codes:** Generate unique invite codes and copyable invite links (`/dashboard?join=...`). Crew members can choose whether they are joining from the **trip start** or **mid-route** at a specific stop and date.
- **Late Joiners & Early Leavers:** Records exact `joined_at` / `joined_stop_id` and `left_at` / `left_stop_id` metadata so late joiners and early leavers are only included in relevant expenses.
- **Role-Based Access & Trip Privacy:** Distinguishes **Trip Admin (`admin`)** and **Member (`member`)** roles. Enforced Supabase Row-Level Security ([`supabase/migrations/20261208_trip_privacy_rls.sql`](./supabase/migrations/20261208_trip_privacy_rls.sql)) prevents non-members from viewing or querying trips they do not belong to. Admins can manage members, close trips, or delete trips directly from the dashboard.
- **Multi-User Live Sync:** Real-time subscriptions via **Supabase Realtime** synchronize stops, travel modes, members, expenses, splits, and settlements across connected browsers without manual refreshes.

### 2. Multi-Stop Collaborative Route Planning
- **Flexible Route Chain:** Supports an origin, destination, and unlimited intermediate stops (`Delhi → Jaipur → Ajmer → Pushkar → Udaipur`).
- **Mid-Trip Edits & Reordering:** Insert a stop between any two existing legs (`+ Insert Stop Here`), reorder stops up/down, edit times/notes, or flip route direction anytime with persisted stop ordering and `set_trip_route_endpoints` / `set_trip_origin_travel_mode` RPCs.
- **Per-Leg Travel Modes:** Select distinct travel modes between every consecutive stop pair: **Car / Cab**, **Bus**, **Train**, **Flight**, **Bike / Two-Wheeler**, or **Walking**.
- **Rich Stop Metadata:** Track planned arrival/departure timestamps, duration of stay, and expedition notes shared with every traveler.

### 3. Expense Tracking & Fair Splitting
- **Full Expense Schema:** Record title, amount, category (**Stay**, **Food**, **Transport**, **Activities**, **Shopping**, **Other**), expense date, optional route stop pin, single payer, and split participants.
- **Split Modes & Inherent Fixed Costs:** Supports **Equal Split** across selected members and **Exact Amount** custom splits per member, plus a **Fixed / upfront cost** flag (`is_fixed_cost`) for prepaid hotels, cabs, rentals, and tickets.
- **Late-Joiner & Early-Leaver Auto-Scoping:** Automatically scopes default participants to active members on that date and stop, while allowing a Trip Admin to explicitly override membership for shared fixed costs.
- **Exact Rounding Guarantee:** Integer minor-unit (paise) arithmetic ensures individual splits always sum exactly to the expense total.

### 4. Live Balances & End-of-Trip Settlement
- **Live Running Balances:** Always displays each member's real-time net balance (`+` owed, `-` owes, or settled) on the ledger.
- **Trip Closure & Analytics:** Closing a trip locks active edits and presents KPI cards (**Total Trip Spend**, **Per-Person Average**, **Total Expenses**, **Min Transfers**), interactive **Recharts** visualizations (**Category breakdown** donut chart, **Day-wise spending** area chart, **Paid vs. Consumed** comparison), and the minimized settlement transfer plan.

---

## Extra Features Implemented

Every extra feature below is live in the deployed application and interactive in both authenticated trips and `/demo`:

| # | Extra Feature | What It Does | Key Files |
| :--- | :--- | :--- | :--- |
| 1 | **Zero-Auth Interactive Demo (`/demo`)** | Instant, resettable Rajasthan Trip preloaded with multi-stop travel modes, fixed hotel costs, a mid-trip stop addition (**Ajmer**), a late joiner (**Neha**), and an early leaver (**Riya**), plus role switching (`Admin: Aman`, `Member: Riya`, `Late Joiner: Neha`). | [`src/app/demo/page.tsx`](./src/app/demo/page.tsx) |
| 2 | **Interactive Leaflet Expedition Map & Animated Playback** | Dark OpenStreetMap cartographic atlas with numbered stop markers, join/leave badges, travel-mode-colored dashed legs, coordinate lookup across 39 curated cities + Nominatim geocoding fallback, and an animated **Play Journey** tracer (`1.8s / leg`). | [`src/components/RouteMap.tsx`](./src/components/RouteMap.tsx) |
| 3 | **Debt Simplification SVG Network Graph** | Visual SVG ledger comparing **Raw IOUs** (every direct expense debt) vs. **Simplified Transfers** (minimized transfers), with hover/tap member highlighting and redundant-transfer savings badge. | [`src/components/DebtNetworkGraph.tsx`](./src/components/DebtNetworkGraph.tsx) |
| 4 | **Trip Chronometer (Time-Machine Bar)** | Interactive day scrubber (`LIVE` or `Day 1 … Day N`) that previews exact active stops, expenses, live balances, and settlement transfers on any historical trip day. | [`src/components/TimeMachineBar.tsx`](./src/components/TimeMachineBar.tsx) |
| 5 | **AI Route Direction & Per-Stop Field Guide** | Optional Gemini-powered destination scout, full multi-stop itinerary generator, mid-route stop suggester, and per-stop **✦ FIELD GUIDE** (highlights, local food, travel tips) backed by a curated **Offline Atlas**. | [`src/app/api/ai-concierge/route.ts`](./src/app/api/ai-concierge/route.ts), [`src/app/api/ai-route-direction/route.ts`](./src/app/api/ai-route-direction/route.ts) |
| 6 | **One-Tap UPI Deep Links & WhatsApp Split Export** | Generates `upi://pay?...` deep links for INR settlements alongside one-click copyable plain-text settlement summaries for group chat, plus `Mark as settled` confirmation state. | [`src/components/settlement-analytics.tsx`](./src/components/settlement-analytics.tsx) |
| 7 | **Exportable PNG Expedition Souvenir Receipt & Awards** | HTML5 Canvas generator downloads a `1200×900` Edition '74 serrated-edge trip receipt PNG, paired with **Expedition Awards** (*The Trip Bank*, *Top Category*, *Fashionably Late*, *Early Departure*, *Biggest Single Splurge*). | [`src/lib/receiptCanvas.ts`](./src/lib/receiptCanvas.ts), [`src/lib/awards.ts`](./src/lib/awards.ts) |
| 8 | **Web Audio Tactile SFX Engine** | Zero-asset synthesized Web Audio sound effects (split-flap cascade, mechanical click, typewriter clack, rubber stamp, station chime, cash register bell) with persistent mute toggle. | [`src/lib/retroSfx.ts`](./src/lib/retroSfx.ts), [`src/components/SfxToggle.tsx`](./src/components/SfxToggle.tsx) |
| 9 | **Outage Resilience, Offline Snapshots & Custom Error Pages** | Automatic `Offline Atlas` fallback with `8s` Gemini timeouts and `60s`–`120s` cooldowns, `4s` Nominatim geocoding circuit breaker, `localStorage` read-only trip snapshots during Supabase outages, and custom `404` / error recovery pages. | [`src/app/not-found.tsx`](./src/app/not-found.tsx), [`src/app/error.tsx`](./src/app/error.tsx), [`src/app/global-error.tsx`](./src/app/global-error.tsx) |

---

## How Late-Joiner, Early-Leaver & Settlement Logic Works

All financial logic in [`src/lib/settlement.ts`](./src/lib/settlement.ts) is deterministic and operates strictly on integer minor units (`amount_paise`, `share_paise`) so floating-point precision errors cannot occur.

### 1. Member Eligibility Scoping (`getEligibleMembers`)
When creating or evaluating an expense on `expenseDate` (optionally pinned to `stopId`), TripSplit checks two constraints:
1. **Date Window:** `joined_at <= expenseTime`, and if `left_at` is set, `expenseTime <= left_at`.
2. **Stop Order Window (when pinned to a stop):** If the expense references a stop with `order_index`, and the member has `joined_stop_id` or `left_stop_id`, TripSplit enforces:
   ```
   joinedStopOrder <= expenseStopOrder <= leftStopOrder
   ```
- **Example (`/demo` Rajasthan Trip):**
  - **Jaipur Hotel Booking (₹9,000, Day 1, Jaipur)** & **Dinner in Jaipur (₹2,400, Day 2, Jaipur):** Split 3 ways across **Aman**, **Riya**, and **Karan** (`₹3,000 + ₹800 = ₹3,800` each). **Neha** joined at **Ajmer (Day 4)**, so she is automatically excluded (`₹0`).
  - **Scooter Rental (₹1,200, Day 4, Ajmer):** Split 4 ways across **Aman, Riya, Karan, and Neha** (`₹300` each).
  - **Udaipur Lake Boat Ride (₹1,500, Day 5):** **Riya** departed at **Pushkar (Day 5)**, so this is split 3 ways across **Aman, Karan, and Neha** (`₹500` each).
- **Admin Override:** A Trip Admin can manually include or exclude any member when logging an expense (for example, adding a late joiner to an upfront `is_fixed_cost` hotel or cab booking).

### 2. Zero-Drift Remainder Distribution (`calculateEqualSplits`)
When dividing integer `amountPaise` across $N$ selected members:
- Each member receives base share: `Math.floor(amountPaise / N)`
- Remainder `R = amountPaise % N` paise (`0 <= R < N`) is assigned `+1` paisa to the first `R` members in the split array.
- Invariant: $\sum_{k=1}^{N} \text{sharePaise}_k \equiv \text{amountPaise}$ holds for every input (e.g., `₹100.00` = `10000` paise split 3 ways becomes `3334`, `3333`, `3333` paise = `₹100.00`).

### 3. Self-Paid Exclusion & Greedy Debt Simplification (`calculateBalancesAndSettlement`)
1. **Raw Pairwise IOUs (`calculateRawPairwiseDebts`):** Skips splits where `paid_by_member_id === split.member_id` so the payer's own share is never treated as owed to themselves.
2. **Net Member Balances:** For every member, $\text{netBalance} = \text{totalPaid} - \text{totalConsumed}$. Because total paid across all expenses equals total split shares across all members, $\sum \text{netBalance} \equiv 0$.
3. **Greedy Debtor-Creditor Matching:**
   - Creditors ($\text{netBalance} > 0$) and Debtors ($\text{netBalance} < 0$) are sorted descending by remaining magnitude.
   - At each step, the largest unmatched debtor pays $\min(\text{debtor.remaining}, \text{creditor.remaining})$ to the largest unmatched creditor until all remaining balances hit zero.
   - Circular debts ($A \to B \to C \to A$) and multi-payer overlaps collapse automatically into at most $M - 1$ transfers. In the Rajasthan demo, **8 raw pairwise IOUs collapse into 3 transfers**:
     - `Karan → Aman: ₹3,400`
     - `Riya → Aman: ₹1,700`
     - `Neha → Aman: ₹800`

---

## Screenshots & Brand Artwork

### Application Walkthrough

<table>
  <tr>
    <td width="50%">
      <strong>Landing Page &amp; Split-Flap Departure Board (<code>/</code>)</strong><br />
      <img src="./docs/screenshots/landing.png" alt="TripSplit landing page with split-flap board and Rajasthan poster" />
    </td>
    <td width="50%">
      <strong>Authenticated Travel Dashboard (<code>/dashboard</code>)</strong><br />
      <img src="./docs/screenshots/dashboard.png" alt="TripSplit authenticated dashboard" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Interactive Leaflet Route Atlas &amp; Playback (<code>/demo</code>)</strong><br />
      <img src="./docs/screenshots/demo-route-map.png" alt="Interactive Leaflet route map with travel modes" />
    </td>
    <td width="50%">
      <strong>Multi-Stop Route Timeline &amp; Mid-Trip Join Markers</strong><br />
      <img src="./docs/screenshots/demo-route-stops.png" alt="Multi-stop itinerary showing Neha joining at Ajmer" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Live Running Balances &amp; Itemized Expenses</strong><br />
      <img src="./docs/screenshots/demo-expenses.png" alt="Live balances strip and itemized expenses" />
    </td>
    <td width="50%">
      <strong>Crew Passports (Late Joiner &amp; Early Leaver Badges)</strong><br />
      <img src="./docs/screenshots/demo-members.png" alt="Member passports showing entry and departure stops" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Expedition Awards, Category &amp; Day-Wise Analytics</strong><br />
      <img src="./docs/screenshots/demo-settlement-charts.png" alt="Settlement awards, category donut chart, and day-wise area chart" />
    </td>
    <td width="50%">
      <strong>Debt Simplification SVG Graph (8 IOUs → 3 Transfers)</strong><br />
      <img src="./docs/screenshots/demo-debt-graph.png" alt="Debt simplification SVG network graph" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Minimized Settlement Plan, UPI Deep Links &amp; Confirmation</strong><br />
      <img src="./docs/screenshots/demo-settlement-plan.png" alt="Minimized settlement transfer list with UPI deep link" />
    </td>
    <td width="50%">
      <strong>Exportable 1200×900 PNG Expedition Souvenir Receipt</strong><br />
      <img src="./docs/screenshots/souvenir-receipt.png" alt="Downloaded TripSplit PNG souvenir receipt" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <strong>Custom Edition '74 Error &amp; 404 Timetable Recovery Page (<code>not-found.tsx</code>)</strong><br />
      <img src="./docs/screenshots/not-found.png" alt="Custom 404 station not found page" width="72%" />
    </td>
  </tr>
</table>

### Brand Artwork (`public/brand/`)

<table>
  <tr>
    <td width="55%" align="center">
      <strong>Illustrated Rajasthan Expedition Poster</strong> (<code>public/brand/hero-poster.png</code>)<br /><br />
      <img src="./public/brand/hero-poster.png" alt="TripSplit Rajasthan expedition poster artwork" width="320" />
    </td>
    <td width="45%" align="center">
      <strong>Expedition Crest Badge</strong> (<code>public/brand/logo-badge.png</code>)<br /><br />
      <img src="./public/brand/logo-badge.png" alt="TripSplit crest badge artwork" width="220" />
    </td>
  </tr>
</table>

---

## Tech Stack & Architecture

- **Framework:** Next.js `16.5.0` (App Router, Turbopack, `cacheComponents: true`) + React `19.3.1` + TypeScript `5`
- **Styling:** Tailwind CSS `4.3.3` + custom Edition '74 design tokens (`Space Grotesk` display/UI, `Space Mono` ledger numbers)
- **Database, Auth & Realtime:** Supabase PostgreSQL, Supabase Email Auth, Row-Level Security policies, transactional PL/pgSQL RPCs (`get_trip_join_options`, `join_trip_by_code`, `set_trip_member_route`, `leave_trip_from_route`, `create_expense_with_splits`, `set_trip_origin_travel_mode`, `set_trip_route_endpoints`), and Supabase Realtime
- **Maps & Charts:** Leaflet `1.9.4` (OpenStreetMap tiles + Nominatim geocoding with offline coordinate atlas), Recharts `3.11.3`
- **AI Guidance (Optional):** `@google/genai` `3.7.0` (`gemini-3.5-flash-lite` / `gemini-3.8-flash`) with deterministic offline fallback

### Routes & API Endpoints

| Route | Purpose |
| :--- | :--- |
| `/` | Landing page with rotating split-flap departure board, illustrated poster, and sign-in / account creation |
| `/demo` | Zero-auth interactive **Rajasthan Trip** sandbox with role switcher and one-click `Reset Demo` |
| `/dashboard` | Authenticated user hub: create trips, join via invite code/link (trip start or mid-route), view/delete owned trips |
| `/trip/[id]` | Full collaborative workspace: Route, Expenses, Members, Settlement, Time-Machine bar, and Realtime sync |
| `POST /api/ai-concierge` | Per-stop `✦ FIELD GUIDE` and mid-route stop suggestions with `8s` timeout, `60s` cooldown, and `Offline Atlas` fallback |
| `POST /api/ai-route-direction` | Origin-to-destination route planning and destination ideas with `8s` timeout, `60s`–`120s` cooldown, and `Offline Atlas` fallback |

---

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
# Optional Gemini API key; the concierge uses a curated offline guide when unset.
GEMINI_API_KEY=
```

- `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY` *(Required for multi-user persistence & auth)* — Your Supabase project URL and anonymous public key.
- `GEMINI_API_KEY` *(Optional)* — Enables live Gemini travel suggestions; when unset or rate-limited, `/api/ai-concierge` and `/api/ai-route-direction` automatically serve the curated **Offline Atlas**.

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env.local
   ```
   Fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (and optionally `GEMINI_API_KEY`).

3. **Initialize the Supabase database:**
   - Open your **Supabase SQL Editor** and execute [`supabase/schema.sql`](./supabase/schema.sql) (idempotent; safe to re-run).
   - If upgrading an older database, also run the migrations in [`supabase/migrations/`](./supabase/migrations/):
     - [`20261207_route_direction.sql`](./supabase/migrations/20261207_route_direction.sql)
     - [`20261208_delete_trip_policy.sql`](./supabase/migrations/20261208_delete_trip_policy.sql)
     - [`20261208_trip_privacy_rls.sql`](./supabase/migrations/20261208_trip_privacy_rls.sql)
   - In **Supabase Authentication → Providers**, enable **Email** sign-in.

4. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000), or go straight to [http://localhost:3000/demo](http://localhost:3000/demo) to test the Rajasthan Trip without signing in.

---

## Verification

Run type-checking, linting, and production build checks locally:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

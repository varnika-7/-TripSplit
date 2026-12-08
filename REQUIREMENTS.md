# TripSplit — Requirements Checklist

Source: `TripSplit-1.pdf` (GDG IIT Patna × Hack2Skill)

> **Status Legend**: `[ ]` Not started · `[/]` In progress · `[x]` Implemented & verified

---

## 1. Tech Stack & Architectural Constraints

- [x] React + Vite + TypeScript frontend
- [x] Tailwind CSS styling with Editorial Travel Journal & Vintage Boarding Pass design system (`#F5F0E6` parchment, `#343F2E` forest olive, `#B96343` terracotta, Fraunces + DM Sans + IBM Plex Mono, responsive mobile-first layouts)
- [/] Supabase for PostgreSQL, Authentication, RLS, and Realtime collaboration. Migrations 001–006 and authorization checks passed local PostgreSQL smoke tests. Hosted Auth and Realtime require project verification.
- [x] Recharts for end-of-trip analytics charts
- [x] Leaflet + OpenStreetMap for optional interactive route map (graceful fallback if map tiles/geocoding fail)
- [x] Vercel deployment configuration (free-tier only, zero paid API dependencies)
- [x] Deterministic monetary engine using **integer minor currency units** (e.g., paise/cents) — never floating point arithmetic or LLM output for money
- [x] Secrets strictly via environment variables; `.env.example` provided; no keys committed

---

## 2. Core Functional Requirements (Section 4)

### 4.1 Trip & Group Management
- [x] Create trip with name, origin, destination, start/end dates, and base currency
- [x] Invite members via shareable invite link and join code
- [x] Join an ongoing trip at any time; record exact `joined_at` timestamp
- [x] Mark a member as left/inactive from a specific `left_at` timestamp so they are excluded from later expenses
- [x] Role-based access: **Trip Admin** (manage members, trip settings, close/reopen trip, override late-joiner expense inclusion) and **Member**
- [/] Multi-user shared state with live/refresh synchronization across participants

### 4.2 Multi-Stop Route Planning
- [x] Support origin, destination, and arbitrary number of intermediate stops
- [x] Add, edit, remove, and reorder stops at any time (including inserting a stop between two existing stops)
- [x] Per-leg travel mode selection between consecutive stops: `car/cab`, `bus`, `train`, `flight`, `bike/two-wheeler`, `walking`
- [x] Per-stop metadata: planned arrival/departure date & time, duration of stay, and notes
- [x] Shared route visible to all trip members; concurrent edits safe from data loss/corruption

### 4.3 Expense Tracking & Splitting
- [x] Add expense: title, amount, category (`stay`, `food`, `transport`, `activities`, `shopping`, `other`), date/time, payer (single person), and participant split list
- [x] Support **Equal split** among selected participants
- [x] Support **Exact amounts** per person (strictly validated to equal total)
- [x] **Late joiner & early leaver rule**: members joining on Day N are excluded by default from expenses dated before `joined_at`; members leaving on Day M are excluded by default from expenses dated after `left_at`
- [x] **Admin explicit override**: Trip Admin can explicitly include a late joiner or early leaver in an out-of-window expense
- [x] **Fixed / upfront costs** (e.g., pre-booked hotels, cabs, rentals, tickets) enterable in advance with explicit payer/participant selection
- [x] **Exact deterministic rounding**: remainder minor units distributed deterministically so `sum(shares) === expense_amount` always holds

### 4.4 Live Balances
- [x] Display each member's live running net balance (`paid - consumed`, showing who is owed vs. who owes) at any point during the trip

### 4.5 End-of-Trip Analysis & Settlement
- [x] Trip Admin can close the trip to trigger final settlement view
- [x] Display total trip cost and per-person average/actual spend
- [x] Category-wise spend breakdown (Recharts visualization)
- [x] Day-wise spending trend (Recharts visualization)
- [x] Paid vs. Consumed comparison per member
- [x] Minimised settlement plan ("Who pays whom & how much") using deterministic debt simplification

### 4.6 Frontend & UX
- [x] Consistent travel-fintech design system (typography, spacing, parchment, forest olive, and terracotta palette, subtle motion)
- [x] Mobile-first responsive navigation (desktop sidebar/topbar + mobile bottom nav / drawer)
- [x] Meaningful loading, empty, and error states across all views
- [x] Quick low-friction expense entry & intuitive route editing

### 4.7 Deployment & Deliverables
- [ ] Publicly deployed URL on Vercel with pre-filled interactive demo trip ("Rajasthan Trip") accessible to evaluators
- [x] Complete `README.md` (overview, features, tech stack, setup steps, env vars, late-joiner & settlement logic explanation, extra features list, screenshot).
- [x] `.env.example` supplied with required `VITE_SUPABASE_*` variables

---

## 3. Mandatory Edge Cases (Section 5)

- [x] **Person joins mid-trip**: excluded from earlier expenses by default unless explicitly included by Admin
- [x] **Person leaves early**: excluded from expenses after exit timestamp by default
- [x] **Partial split**: only selected members' balances and consumed totals are affected
- [x] **Self-paid split**: payer's own share reduces their net owed amount (`net = paid - share`), never generating a self-debt
- [x] **Indivisible amounts**: deterministic remainder distribution guarantees zero penny/paise drift
- [x] **Circular debts (`A -> B -> C -> A`)**: eliminated via net-balance min-cash-flow simplification
- [x] **Concurrent edits**: version/optimistic concurrency handling + atomic stop/expense updates prevent silent overwrites
- [x] **Mid-route insertion**: inserting a stop between existing stops updates order indices and adjacent leg travel modes cleanly
- [x] **Leg travel mode update**: mode change persists accurately for the specific consecutive stop pair

---

## 4. Phase 1 Deliverables (Current Milestone)

- [x] Analyze `TripSplit-1.pdf` and produce detailed implementation plan
- [x] Create `REQUIREMENTS.md` checklist
- [x] Verify Node.js, npm, and Git availability (Git present; Node.js v26.14.0 and npm 11.21.3 installed via winget with approval)
- [x] Initialize React + Vite + TypeScript + Tailwind CSS project
- [x] Build frontend foundation: Editorial Landing page, Login/Signup screens, My Trips pass archive, Trip Dashboard, and navigation for Itinerary, Expenses, Members, and Journey Summary
- [x] Populate clearly labelled sample multi-trip data (`upcoming`, `ongoing`, `completed`) for UI preview with zero hardcoded destination branding in components
- [x] Run locally and verify (`tsc -b && vite build` passed; local Vite dev server responded HTTP 200 on `/`, `/src/App.tsx`, and `/src/features/trips/MyTripsPage.tsx`; visual browser inspection by user recommended since Chrome DevTools MCP is unavailable in this environment)

## 5. Travel Ledger Extensions

- [x] Trip Wrapped with personalized totals, category breakdown, top contributor, largest receipt, peak day, and downloadable PNG.
- [x] Participant selection and live previews for equal, exact-amount, and percentage splits, with integer rounding and Supabase persistence.
- [x] Smart settlement instructions, payer/admin payment recording, immutable history, and outstanding balances adjusted for payments.
- [x] Personal spending insights and category and daily charts based on stored expense shares.
- [x] IndexedDB expense queue, cached trip snapshots, installable app shell, automatic retry, and review of rejected drafts.
- [/] Apply migrations through 004 to hosted Supabase, configure Auth redirects and SMTP, and verify hosted Auth, Realtime, and offline restart on target devices.

## 6. Trip Management

- [x] Owner-only trip details, ownership transfer, and permanent deletion with ledger and pending receipt checks.
- [x] Archive and restore completed trips with a read-only archive and preserved insights.
- [x] Leave trips with a settled balance while preserving historical records.
- [/] Apply migration 005 to hosted Supabase and verify owner/member controls on the deployed project.
- [/] Apply migration 006 to hosted Supabase and verify invitation redemption and membership reactivation.

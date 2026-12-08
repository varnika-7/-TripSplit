# TripSplit

## Live Demo

https://trip-split-navy.vercel.app/

Try the Rajasthan demo — no account required.
### Travel together. Split smarter. Remember everything.

A group travel companion that brings expense sharing, travel planning and trip memories together in one place.

TripSplit takes the awkwardness out of managing group expenses, so you can spend less time calculating who owes whom and more time enjoying the journey.

---

## The Problem

Group trips are exciting. Managing their expenses isn't.

- Not everyone participates in every activity.
- Different people pay for different things.
- Calculating individual expenses becomes complicated.
- Poor internet connectivity makes tracking expenses difficult.
- Trip memories and financial records end up scattered across different applications.

TripSplit brings these experiences together through a single collaborative travel journal.

## What Makes TripSplit Different?

### Trip Wrapped

Turn your journey into a visual recap. Explore trip spending statistics, memorable financial milestones and personalized insights. Export your recap as an image to keep or share.

### Participation-Based Splitting

Not everyone ordered the same food or joined the same activity?

Simply select the members who participated in an expense. TripSplit calculates their individual shares while excluding everyone else.

### Smart Settlements

Skip unnecessary back-and-forth payments. TripSplit simplifies group debts using net balances and generates straightforward settlement instructions.

### Personal Spending Insights

Understand where your money went through personalized spending charts. See the difference between what you paid upfront and what you actually spent.

### Offline Expense Logging

No internet? Keep recording expenses.

New receipts are saved locally and synchronized when connectivity returns, making TripSplit useful even in destinations with unreliable network coverage.

---

## Core Features

| Feature | Description |
|---|---|
| Digital Travel Passes | Create and organize your trips |
| Collaborative Trips | Invite friends through links or pass codes |
| Shared Expense Ledger | Record and manage group expenses |
| Flexible Splitting | Equal, exact-amount and percentage expense splitting |
| Smart Settlements | Simplified payment instructions and settlement history |
| Journey Summary | Personal spending insights and Trip Wrapped |
| Travel Itinerary | Organize destinations and transport segments |
| Interactive Maps | Visualize trip stops |
| Trip Management | Manage members, edit, archive and delete trips |
| Offline Support | Record expenses without continuous internet access |
| Secure Authentication | Supabase-powered user accounts |
| Responsive Interface | Access trips across desktop and mobile devices |

## Design Philosophy

TripSplit combines the aesthetic of a **travel journal with vintage boarding passes**.

Instead of a conventional financial dashboard, the interface draws inspiration from travel documents, paper textures, editorial typography and personal journey archives.

Every trip is designed to feel like a journey worth remembering, not just another spreadsheet.

## Try the Demo

Explore the built-in Rajasthan trip demo directly from the cover page.

No account is required to experience the demo. Changes made in demo mode remain local to the session.

![Rajasthan Heritage Circuit journal with a boarding pass, traveller balances and route timeline](docs/rajasthan-journal.png)

<img src="docs/rajasthan-itinerary-mobile.png" alt="Mobile Rajasthan itinerary editor with labelled stop fields and a visible focus indicator" width="320">

---

## How It Works

1. **Create a trip** — Set your destination, dates and currency.
2. **Invite your friends** — Share a travel pass code or invitation link.
3. **Record expenses** — Select the payer and participating members.
4. **Track spending** — Explore shared balances and individual insights.
5. **Settle up** — Follow simplified payment instructions.
6. **Relive the journey** — Explore your personalized Trip Wrapped.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Backend | Supabase |
| Database | PostgreSQL |
| Authentication | Supabase Auth |
| Data Visualization | Recharts |
| Maps | Leaflet |
| Offline Storage | IndexedDB |
| Offline Application | Service Worker / PWA |
| Deployment | Vercel |

## Getting Started

### Prerequisites

- Node.js 22.18+ and npm
- A Supabase account

### Installation

Clone the repository and navigate to the project directory.

Install dependencies:

`npm ci`

Copy `.env.example` to `.env.local` and configure:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Use your Supabase project URL and publishable key. Never expose the service-role key in the frontend.

### Database Setup

Create a Supabase project and execute the SQL migrations in `supabase/migrations/` in numerical order through migration 006. Migration 006 rotates any active four-character legacy invite suffixes. Share the refreshed codes if a trip used a legacy invitation.

Enable email authentication and configure the appropriate redirect URLs.

### Run Locally

`npm run dev`

Open the localhost URL displayed in the terminal.

### Local Checks

```sh
npm run lint
npm run typecheck
npm test
npm run test:coverage
npm run build
```

ESLint checks TypeScript, React hooks, and JSX accessibility. Node runs the domain and integration tests without Supabase credentials. The coverage report includes the domain, trip mapping, demo trip setup, and IndexedDB and sync modules.

GitHub Actions runs the quality checks and applies all migrations to a disposable PostgreSQL instance. The SQL regression suite checks invitation and membership permissions, RLS, receipt upload retries, rounding, and stale receipt writes.

The production output is generated in the `dist/` directory.

## Architecture

The React frontend communicates with Supabase for authentication, shared trip data and database operations.

PostgreSQL Row Level Security policies and database functions provide access controls and transactional operations. Realtime subscriptions keep supported trip data synchronized across members.

App handles screen navigation and sessions. The trip archive hook handles loading and offline cache fallback, while the trip workspace owns mutations. Receipt and stop editors share pure domain validation with the test suite. Supabase queries infer their response types from the browser-facing schema, then map database records to domain types at the service boundary.

IndexedDB stores pending offline receipts, while a service worker caches the application shell.

## Expense Calculation

TripSplit calculates each member's net balance using:

**Net Balance = Amount Paid − Individual Expense Share**

- Positive balance: money to receive.
- Negative balance: money to pay.

The expense timestamp determines default participation. Late joiners, early leavers, and travellers in an inactive window are excluded unless a trip admin explicitly includes them. Accepted expense shares are stored to preserve the original ledger as membership changes.

Equal splits distribute rounding differences deterministically, and exact splits must match the total expense amount.

Smart Settlements matches debtors and creditors by net balance. Recorded payments adjust outstanding balances while keeping the original expense shares and payment history.

## Offline Usage

Open your trips while connected to prepare them for offline access.

Previously cached trips remain available with a locally available authenticated session. New receipts are stored on the device and synchronized when the application is open and internet connectivity returns.

Failed synchronizations remain available for review.

Editing synchronized receipts and recording settlements require internet connectivity.

## Deployment

TripSplit is configured for deployment on Vercel.

1. Apply all pending Supabase migrations through 006.
2. Verify database permissions, RLS policies and Realtime configuration.
3. Import the GitHub repository into Vercel.
4. Select the Vite framework preset.
5. Configure the Supabase environment variables.
6. Set the build command to `npm run build`.
7. Set the output directory to `dist`.
8. Deploy and configure the live website URL in Supabase Authentication.
9. Enable email confirmations and configure custom SMTP for public registrations.

Verify multi-user collaboration, invitation links, settlement calculations and offline synchronization before public release.

---

## Built With a Purpose

TripSplit is designed to make group travel more organized, transparent and memorable.

Because the best part of travelling together should be the journey — not figuring out who owes whom.

**Plan together. Travel together. TripSplit.**

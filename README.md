# TripSplit

TripSplit is a group travel journal and expense ledger built with React, TypeScript, Vite, Tailwind, Supabase, Recharts, and Leaflet. The Rajasthan demo is available from the cover page without an account. Demo changes are local to that session.

## Local setup

1. Create a Supabase project. Run the files in `supabase/migrations/` in numerical order in its SQL Editor. For an existing TripSplit database, apply the pending migrations in order. Apply migrations through 005 before deploying Trip Management.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to your project URL and publishable key. Keep the service-role key out of the frontend.
3. In Supabase Auth, enable the email provider and add `http://localhost:5173/**` to Redirect URLs for local development.
4. Run `npm ci`, then `npm run dev`. Use `npm run lint` to check types and `npm run build` to create `dist/`.

## How sharing and settlement work

- Create a trip and share its link or pass code. Members can view the itinerary, ledger, balances, and settlement. Active members can edit open trips. Admins manage travellers, trip settings, and closure.
- A receipt records its payer, occurrence date, and selected participants. A participant who joined later or had already left is excluded by default. An admin can explicitly include them for expenses such as pre-booked costs.
- Equal splits allocate leftover minor units in participant ID order. Exact splits must sum to the receipt total. The database stores the accepted shares so changes to the group do not silently rewrite balances.
- Each balance is the amount paid minus the share consumed. The settlement matches debtors and creditors directly using their net balances, which removes circular debts.
- Shared writes are transactional. Route and expense versions reject stale edits. Supabase sends updates to trip members. The itinerary map is optional and displays stops with coordinates.

## Deploy

1. Apply missing Supabase migrations in ascending order through 005. Confirm that the `supabase_realtime` publication includes `trips` and `trip_members`.
2. In **Authentication ? URL Configuration**, set Site URL to `https://YOUR-HOST/`. Add `https://YOUR-HOST/\?join=*` to Redirect URLs for email confirmation from invite links. Use the same entries for each preview host you intend to test. Enable email confirmations and set up [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for sign-ups outside your Supabase project team.
3. In Vercel, import the repository with the Vite preset and project root as Root Directory. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Production, plus Preview if used. Use the publishable key. The build command is `npm run build` and the output directory is `dist`.
4. When ready, select **Deploy**. Open the HTTPS URL and verify email confirmation from an invite, a two-account expense and settlement flow, and offline receipt sync after reopening the installed app.

The cover page includes the public Rajasthan demo.

## Recaps, payments, and offline use

Journey Summary includes personal spending charts, Trip Wrapped with PNG export, and settlement history. Mark as Paid records an existing transfer in the ledger. The payer or an active Trip Admin can record it.

Open the deployed app and load your trips while connected to prepare the offline cache. On HTTPS or localhost, the production service worker caches the app shell. A locally available Supabase session is required to access cached trips. New receipts are saved to IndexedDB and upload while the app is open and connected. Rejected receipts stay in the queue for review. Signing out clears cached trip snapshots and retains pending receipts for the same account. Edits to synced receipts and settlement recording require connectivity.

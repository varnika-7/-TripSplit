import {
  ArrowRight,
  Compass,
  FileSpreadsheet,
  MapPin,
  Ticket,
  TrainFront,
  Users,
} from 'lucide-react';
import type { Trip } from '../../types/trip';
import { computeMemberBalances } from '../../domain/balances';
import { computeSimplifiedSettlement } from '../../domain/settlement';
import { formatMinorCurrency } from '../../domain/money';
import {
  Badge,
  Button,
  CompassMotif,
  TravelStamp,
  Wordmark,
} from '../../components/ui/Primitives';

export function LandingPage({
  featuredTrip,
  isSignedIn,
  onCreateTrip,
  onJoinTrip,
  onOpenMyTrips,
  onOpenDemoArchive,
  onOpenLogin,
}: {
  featuredTrip: Trip;
  isSignedIn: boolean;
  onCreateTrip: () => void;
  onJoinTrip: () => void;
  onOpenMyTrips: () => void;
  onOpenDemoArchive: () => void;
  onOpenLogin: () => void;
}) {
  const balances = computeMemberBalances(
    featuredTrip.members,
    featuredTrip.expenses
  );
  const transfers = computeSimplifiedSettlement(balances);
  const totalMinor = featuredTrip.expenses.reduce(
    (sum, e) => sum + e.amountMinor,
    0
  );

  return (
    <div className="min-h-screen bg-parchment paper-grain text-olive">
      {/* Editorial Top Header */}
      <header className="border-b border-hairline bg-paper">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Wordmark size="lg" />
            <span className="hidden border-l border-hairline pl-4 font-mono text-[11px] uppercase tracking-[0.14em] text-muted sm:inline-block">
              Edition 01 · Group Travel Ledger
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              variant="ghost"
              onClick={onOpenMyTrips}
              className="px-2.5 py-1.5 text-xs sm:text-sm"
            >
              My Trips
            </Button>
            {!isSignedIn && (
              <Button
                variant="outline"
                onClick={onOpenLogin}
                className="px-3 py-1.5 text-xs sm:text-sm"
              >
                Sign In
              </Button>
            )}
            <Button
              variant="terracotta"
              onClick={onCreateTrip}
              className="hidden px-3.5 py-1.5 text-xs sm:inline-flex sm:text-sm"
            >
              Create a Trip
            </Button>
          </div>
        </div>
      </header>

      {/* Asymmetrical Editorial Hero */}
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-16">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start lg:gap-12">
          {/* Left Editorial Column (7 cols) */}
          <div className="space-y-7 lg:col-span-7">
            <div className="flex items-center gap-3">
              <CompassMotif className="h-6 w-6 text-terracotta" />
              <span className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
                Multi-Stop Planner &amp; Fair Settlement
              </span>
            </div>

            <h1 className="font-display text-4xl font-semibold leading-[1.06] tracking-tight text-olive sm:text-5xl lg:text-6xl">
              Collect memories.{' '}
              <span className="italic text-terracotta-ink">Not debts.</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              A shared travel journal and railway-grade expense ledger for trips
              that never stay A-to-B. Plan multi-stop routes, welcome friends who
              join mid-journey, record shared or exact receipts, and settle with
              the fewest possible transfers.
            </p>

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                variant="terracotta"
                onClick={onCreateTrip}
                className="px-5 py-2.5"
              >
                Create a trip
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                onClick={onJoinTrip}
                className="px-5 py-2.5"
              >
                <Ticket className="h-4 w-4 text-olive" />
                Join a trip
              </Button>
              <button
                type="button"
                onClick={onOpenDemoArchive}
                className="px-2 py-2 font-mono text-xs font-medium uppercase tracking-wider text-olive underline decoration-sand underline-offset-4 hover:text-terracotta-ink"
              >
                Explore Demo Pass →
              </button>
            </div>

            {/* Connected 3-Stage Route Strip */}
            <div className="border-t border-hairline pt-7">
              <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
                How every journey flows
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {[
                  {
                    step: '01',
                    title: 'Plan the route',
                    icon: MapPin,
                    text: 'Chain origins, intermediate stops, and per-leg transport modes.',
                  },
                  {
                    step: '02',
                    title: 'Travel together',
                    icon: Users,
                    text: 'Handle late joiners, early departures, and fixed bookings fairly.',
                  },
                  {
                    step: '03',
                    title: 'Settle cleanly',
                    icon: FileSpreadsheet,
                    text: 'Generate an itemised journey summary with minimal transfers.',
                  },
                ].map((stage, idx) => {
                  const Icon = stage.icon;
                  return (
                    <div
                      key={stage.step}
                      className="relative rounded-md border border-hairline bg-paper p-4"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-terracotta-ink">
                          {stage.step}
                        </span>
                        <Icon className="h-4 w-4 text-sage" />
                      </div>
                      <h2 className="mt-2 font-display text-base font-semibold text-olive">
                        {stage.title}
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-muted">
                        {stage.text}
                      </p>
                      {idx < 2 && (
                        <span
                          aria-hidden="true"
                          className="absolute -right-4 top-1/2 hidden h-px w-4 border-t border-dashed border-sand sm:block"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Boarding Pass Preview Column (5 cols) */}
          <div className="space-y-5 lg:col-span-5">
            <div className="overflow-hidden rounded-md border border-hairline bg-paper shadow-ticket">
              <div className="flex items-center justify-between bg-olive px-5 py-3.5 text-paper">
                <div className="flex items-center gap-2">
                  <TrainFront className="h-4 w-4 text-sand" />
                  <span className="font-mono text-[11px] uppercase tracking-[0.16em]">
                    Sample Boarding Pass (Demo)
                  </span>
                </div>
                <span className="font-mono text-xs text-sand-light">
                  {featuredTrip.inviteCode}
                </span>
              </div>

              <div className="space-y-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
                      Example Itinerary
                    </div>
                    <h3 className="mt-0.5 font-display text-xl font-semibold text-olive">
                      {featuredTrip.name}
                    </h3>
                  </div>
                  <TravelStamp
                    label={featuredTrip.status}
                    sublabel={`${featuredTrip.members.length} Travellers`}
                    tone="terracotta"
                  />
                </div>

                <div className="grid grid-cols-3 items-center gap-2 rounded-sm border border-hairline bg-parchment/70 px-3.5 py-3">
                  <div>
                    <div className="font-mono text-[10px] uppercase text-muted">
                      From
                    </div>
                    <div className="font-display text-sm font-semibold text-olive">
                      {featuredTrip.origin}
                    </div>
                  </div>
                  <div className="flex flex-col items-center">
                    <span className="font-mono text-[10px] text-muted">
                      {featuredTrip.stops.length} stops
                    </span>
                    <div className="my-1 w-full border-t border-dashed border-sand" />
                    <Compass className="h-3.5 w-3.5 text-terracotta" />
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-[10px] uppercase text-muted">
                      To
                    </div>
                    <div className="font-display text-sm font-semibold text-olive">
                      {featuredTrip.destination}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-olive">
                  {featuredTrip.stops.map((stop, idx) => (
                    <div key={stop.id} className="flex items-center gap-1.5">
                      <span className="rounded-sm border border-hairline bg-parchment px-2 py-0.5">
                        {stop.name}
                      </span>
                      {idx < featuredTrip.stops.length - 1 && (
                        <span aria-hidden="true" className="text-muted">· ·</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="ticket-perforation mx-0" />

              <div className="space-y-3 bg-paper px-5 py-4">
                <div className="flex items-baseline justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                    Recorded Expenditure
                  </span>
                  <span className="font-mono text-lg font-semibold tabular-nums text-olive">
                    {formatMinorCurrency(totalMinor, featuredTrip.baseCurrency)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-muted">Simplified Settlement</span>
                  <span className="font-mono font-medium text-terracotta-ink">
                    {transfers.length} transfer{transfers.length === 1 ? '' : 's'}{' '}
                    needed
                  </span>
                </div>

                <Button
                  variant="primary"
                  onClick={onOpenDemoArchive}
                  className="mt-1 w-full"
                >
                  Inspect Demo Pass
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md border border-hairline bg-paper px-4 py-3 text-xs text-muted">
              <span>Supabase Auth &amp; PostgreSQL RLS · Free Tier</span>
              <Badge variant="sage">Phase 2</Badge>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

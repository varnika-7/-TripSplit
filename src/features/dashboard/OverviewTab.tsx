import type { ReactNode } from 'react';
import {
  ArrowRight,
  Calendar,
  Compass,
  MapPin,
  Receipt,
  Users,
} from 'lucide-react';
import type { Trip } from '../../types/trip';
import { computeMemberBalances } from '../../domain/balances';
import { computeSimplifiedSettlement } from '../../domain/settlement';
import { formatMinorCurrency } from '../../domain/money';
import {
  Card,
  CompassMotif,
  MemberAvatar,
  TravelStamp,
} from '../../components/ui/Primitives';
import type { WorkspaceTab } from '../../components/layout/WorkspaceShell';

export function OverviewTab({
  trip,
  onNavigateTab,
  settings,
}: {
  trip: Trip;
  onNavigateTab: (tab: WorkspaceTab) => void;
  settings?: ReactNode;
}) {
  const balances = computeMemberBalances(trip.members, trip.expenses, trip.settlements);
  const transfers = computeSimplifiedSettlement(balances);
  const totalMinor = trip.expenses.reduce((sum, e) => sum + e.amountMinor, 0);
  const memberMap = new Map(trip.members.map((m) => [m.id, m]));

  return (
    <div className="space-y-8">
      {/* Large Editorial Heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted">
            Trip Dispatch · {trip.inviteCode}
          </div>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-olive sm:text-4xl">
            {trip.name}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
        <TravelStamp
          label={trip.status === 'completed' ? 'Journey Complete' : trip.status}
          sublabel={`${trip.stops.length} Stops · ${trip.baseCurrency}`}
          tone={trip.status === 'completed' ? 'sage' : 'terracotta'}
        />
        </div>
      </div>
      {trip.description && <p className="whitespace-pre-wrap break-words text-sm text-muted">{trip.description}</p>}
      {settings}


      {/* Boarding Pass Summary Component */}
      <section className="overflow-hidden rounded-md border border-hairline bg-paper shadow-ticket">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-parchment/70 px-5 py-3">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-olive">
            <CompassMotif className="h-4 w-4 text-terracotta" />
            Group Boarding Pass
          </div>
          <span className="font-mono text-xs text-muted">
            REF: {trip.inviteCode}
          </span>
        </div>

        <div className="grid gap-6 p-6 md:grid-cols-12 md:items-center">
          <div className="md:col-span-4">
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
              Origin
            </div>
            <div className="mt-0.5 font-display text-2xl font-semibold text-olive">
              {trip.origin}
            </div>
          </div>

          <div className="md:col-span-4 flex flex-col items-center justify-center">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
              {trip.stops.length} Stops · {trip.legs.length} Legs
            </span>
            <div className="my-2 flex w-full items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-olive" />
              <div className="flex-1 border-t border-dashed border-sand" />
              <Compass className="h-4 w-4 text-terracotta" />
              <div className="flex-1 border-t border-dashed border-sand" />
              <span className="h-1.5 w-1.5 rounded-full bg-terracotta" />
            </div>
            <span className="font-mono text-[11px] text-olive">
              {trip.startDate} → {trip.endDate}
            </span>
          </div>

          <div className="md:col-span-4 md:text-right">
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
              Destination
            </div>
            <div className="mt-0.5 font-display text-2xl font-semibold text-olive">
              {trip.destination}
            </div>
          </div>
        </div>

        <div className="ticket-perforation" />

        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-5 text-muted">
            <span className="inline-flex items-center gap-1.5 font-mono">
              <Calendar className="h-3.5 w-3.5 text-sage" />
              {trip.startDate} to {trip.endDate}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-sage" />
              {trip.members.length} Travellers ({trip.members.filter((m) => m.status === 'active').length} active)
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('settlement')}
            className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-terracotta-ink hover:underline"
          >
            View Journey Summary ({transfers.length} transfer{transfers.length === 1 ? '' : 's'})
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* Asymmetrical Split: Forest Olive Travel Ledger + Dotted Route Timeline */}
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* Forest Olive Travel Ledger (7 cols) */}
        <section className="rounded-md border border-olive-deep bg-olive p-6 text-paper lg:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-paper/15 pb-4">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand-light">
                Travel Ledger
              </div>
              <h2 className="mt-1 font-display text-xl font-semibold text-paper">
                Expenditure &amp; Personal Balances
              </h2>
            </div>
            <div className="text-right">
              <div className="font-mono text-[10px] uppercase tracking-wider text-paper/70">
                Total Expenditure
              </div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-paper">
                {formatMinorCurrency(totalMinor, trip.baseCurrency)}
              </div>
            </div>
          </div>

          <div className="mt-4 divide-y divide-paper/12">
            {balances.map((bal) => {
              const member = memberMap.get(bal.memberId);
              if (!member) return null;
              const isOwed = bal.netMinor > 0;
              const owes = bal.netMinor < 0;
              return (
                <div
                  key={bal.memberId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div className="flex items-center gap-3">
                    <MemberAvatar
                      initials={member.initials}
                      color={member.accentColor}
                      size="sm"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-paper">
                          {member.name}
                        </span>
                        {member.status === 'left' && (
                          <span className="rounded-sm border border-paper/25 px-1.5 py-0.5 font-mono text-[10px] text-sand-light">
                            Left
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-paper/70">
                        Paid {formatMinorCurrency(bal.paidMinor, trip.baseCurrency)} · Share{' '}
                        {formatMinorCurrency(bal.consumedMinor, trip.baseCurrency)}
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        isOwed
                          ? 'text-sand-light'
                          : owes
                          ? 'text-[#F09A7B]'
                          : 'text-paper/80'
                      }`}
                    >
                      {formatMinorCurrency(bal.netMinor, trip.baseCurrency, {
                        showSign: true,
                      })}
                    </div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-paper/60">
                      {isOwed ? 'is owed' : owes ? 'owes group' : 'settled'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Dotted Route Timeline (5 cols) */}
        <Card className="p-6 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-terracotta" />
              <h2 className="font-display text-lg font-semibold text-olive">
                Route Timeline
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('itinerary')}
              className="font-mono text-xs text-terracotta-ink hover:underline"
            >
              Edit Route →
            </button>
          </div>

          <div className="mt-5 space-y-1">
            {trip.stops.map((stop, idx) => (
              <div key={stop.id} className="flex items-stretch gap-3.5">
                <div className="flex flex-col items-center">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border font-mono text-[11px] font-semibold ${
                      stop.isOrigin || stop.isDestination
                        ? 'border-olive bg-olive text-paper'
                        : 'border-hairline bg-parchment text-olive'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  {idx < trip.stops.length - 1 && (
                    <span className="my-1 w-px flex-1 border-l-2 border-dotted border-sand" />
                  )}
                </div>
                <div className="flex-1 pb-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-olive">
                      {stop.name}
                    </span>
                    <span className="font-mono text-[11px] text-muted">
                      {stop.durationLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted line-clamp-1">
                    {stop.notes || stop.region}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Recent Expenses & Group Members Strip */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="p-6 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-terracotta" />
              <h2 className="font-display text-lg font-semibold text-olive">
                Recent Ledger Entries
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('expenses')}
              className="font-mono text-xs text-terracotta-ink hover:underline"
            >
              All {trip.expenses.length} entries →
            </button>
          </div>

          {trip.expenses.length === 0 ? (
            <p className="py-6 text-sm text-muted">
              No expenses logged yet. Open the Expense Ledger tab to add your first entry.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-hairline">
              {trip.expenses
                .slice(-4)
                .reverse()
                .map((exp) => {
                  const payer = memberMap.get(exp.paidByMemberId);
                  return (
                    <div
                      key={exp.id}
                      className="flex items-center justify-between gap-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-olive">
                          {exp.title}
                        </div>
                        <div className="font-mono text-[11px] text-muted">
                          Day {exp.dayNumber} · Paid by {payer?.name ?? 'Member'} ·{' '}
                          {exp.isFixedCost ? 'Fixed' : exp.splitType}
                        </div>
                      </div>
                      <div className="shrink-0 font-mono text-sm font-semibold tabular-nums text-olive">
                        {formatMinorCurrency(exp.amountMinor, trip.baseCurrency)}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </Card>

        <Card className="p-6 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-sage" />
              <h2 className="font-display text-lg font-semibold text-olive">
                Group Manifest
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('members')}
              className="font-mono text-xs text-terracotta-ink hover:underline"
            >
              Manage →
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {trip.members.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <div className="flex items-center gap-2.5">
                  <MemberAvatar
                    initials={m.initials}
                    color={m.accentColor}
                    size="sm"
                  />
                  <div>
                    <div className="font-medium text-olive">{m.name}</div>
                    <div className="font-mono text-[10px] text-muted">
                      Joined {m.joinedAt.slice(0, 10)}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-[11px] uppercase text-muted">
                  {m.role} · {m.status}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

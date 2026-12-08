import { errorMessage } from '../../lib/errors';
import { useMemo, useState } from 'react';
import { TravellerRecap } from './TravellerRecap';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { SpendingTable } from './SpendingTable';
import { summarizeSpending } from '../../domain/spending';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, CheckCircle2, Lock, Unlock } from 'lucide-react';
import type { SettlementTransfer, Trip } from '../../types/trip';
import { computeMemberBalances } from '../../domain/balances';
import { computeSimplifiedSettlement } from '../../domain/settlement';
import { formatMinorCurrency } from '../../domain/money';
import {
  Button,
  Card,
  MemberAvatar,
  TravelStamp,
} from '../../components/ui/Primitives';

const EARTHY_CATEGORY_COLORS: Record<string, string> = {
  stay: '#343F2E',
  food: '#B96343',
  transport: '#78866B',
  activities: '#C39C77',
  shopping: '#756B5C',
  other: '#46533F',
};

export function SettlementTab({
  trip,
  canManage = true,
  memberId,
  canPay = true,
  onRecordPayment,
  onToggleTripComplete,
}: {
  trip: Trip;
  canManage?: boolean;
  memberId?: string;
  canPay?: boolean;
  onRecordPayment: (transfer: SettlementTransfer, id: string, revision?: number) => Promise<void>;
  onToggleTripComplete: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [pending, setPending] = useState<{ transfer: SettlementTransfer; id: string; revision?: number } | null>(null);
  const record = async () => {
    if (!pending || recording) return;
    setRecording(true);
    setPaymentError('');
    try {
      await onRecordPayment(pending.transfer, pending.id, pending.revision);
      setPending(null);
    } catch (err) {
      setPaymentError(errorMessage(err));
    } finally {
      setRecording(false);
    }
  };
  const balances = useMemo(() => computeMemberBalances(trip.members, trip.expenses, trip.settlements), [trip.members, trip.expenses, trip.settlements]);
  const transfers = useMemo(() => computeSimplifiedSettlement(balances), [balances]);
  const memberMap = useMemo(() => new Map(trip.members.map((member) => [member.id, member])), [trip.members]);
  const spending = useMemo(() => summarizeSpending(trip.expenses, trip.members), [trip.expenses, trip.members]);
  const totalMinor = spending.total;
  const avgPerPersonMinor = trip.members.length ? Math.round(totalMinor / trip.members.length) : 0;
  const categoryData = spending.categories.map(([category, minor]) => ({
    label: category.charAt(0).toUpperCase() + category.slice(1), rawCategory: category, minor, amount: minor / 100,
  }));
  const dayData = spending.days.map(([day, minor]) => ({ label: "Day " + day, minor, amount: minor / 100 }));

  const isCompleted = trip.status === 'completed';

  return (
    <div className="space-y-8">
      {/* Journey Summary Invoice Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted">
            Journey Summary &amp; Itemised Travel Invoice
          </div>
          <h1 className="mt-1 font-display text-3xl font-semibold text-olive sm:text-4xl">
            {trip.name}
          </h1>
          <p className="mt-1 font-mono text-xs text-muted">
            {trip.origin} → {trip.destination} · {trip.startDate} to {trip.endDate}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isCompleted && (
            <TravelStamp
              label="Journey Complete"
              sublabel="Settled Invoice"
              tone="sage"
              className="-rotate-2"
            />
          )}
          <Button
            variant={isCompleted ? 'outline' : 'primary'}
            disabled={!canManage}
            onClick={onToggleTripComplete}
            className="text-xs"
          >
            {isCompleted ? (
              <>
                <Unlock className="h-3.5 w-3.5" />
                Reopen Trip
              </>
            ) : (
              <>
                <Lock className="h-3.5 w-3.5" />
                Close Trip &amp; Stamp Complete
              </>
            )}
          </Button>
        </div>
      </div>

      <nav aria-label="Journey Summary sections" className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-terracotta-ink">
        <a href="#journey-payments" className="underline underline-offset-4">Payments</a>
        <a href="#journey-personal" className="underline underline-offset-4">My Spending and Trip Wrapped</a>
        <a href="#journey-breakdown" className="underline underline-offset-4">Trip Spending</a>
      </nav>

      {/* Itemised Invoice Card */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-olive px-6 py-4 text-paper">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand-light">
              Total Trip Expenditure
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums">
              {formatMinorCurrency(totalMinor, trip.baseCurrency)}
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-paper/70">
              Mean Per Traveller
            </div>
            <div className="font-mono text-lg font-semibold tabular-nums text-sand-light">
              {formatMinorCurrency(avgPerPersonMinor, trip.baseCurrency)}
            </div>
          </div>
        </div>

        {/* Individual Spending & Contributions Table */}
        <div className="p-6">
          <h2 className="font-display text-lg font-semibold text-olive">
            Individual Contributions vs. Actual Consumption
          </h2>
          <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Individual spending and contributions">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hairline font-mono text-[11px] uppercase tracking-wider text-muted">
                  <th scope="col" className="py-2.5 pr-4">Traveller</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Paid Out</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Consumed Share</th>
                  <th scope="col" className="py-2.5 pl-4 text-right">Net Position</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {balances.map((b) => {
                  const m = memberMap.get(b.memberId);
                  if (!m) return null;
                  return (
                    <tr key={b.memberId}>
                      <th scope="row" className="py-3 pr-4">
                        <div className="flex items-center gap-2.5">
                          <MemberAvatar
                            initials={m.initials}
                            color={m.accentColor}
                            size="sm"
                          />
                          <span className="font-medium text-olive">
                            {m.name}
                          </span>
                        </div>
                      </th>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-olive">
                        {formatMinorCurrency(b.paidMinor, trip.baseCurrency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-muted">
                        {formatMinorCurrency(b.consumedMinor, trip.baseCurrency)}
                      </td>
                      <td
                        className={`py-3 pl-4 text-right font-mono font-semibold tabular-nums ${
                          b.netMinor < 0
                            ? 'text-terracotta-ink'
                            : 'text-olive'
                        }`}
                      >
                        {formatMinorCurrency(b.netMinor, trip.baseCurrency, {
                          showSign: true,
                        })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="ticket-perforation" />

        {/* Simplified Settlement Instructions */}
        <div id="journey-payments" className="scroll-mt-20 bg-parchment/50 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-olive">
              Settlement Instructions ({transfers.length} Minimised Payment
              {transfers.length === 1 ? '' : 's'})
            </h2>
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
              Zero Circular Debts
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {transfers.map((t, idx) => {
              const from = memberMap.get(t.fromMemberId);
              const to = memberMap.get(t.toMemberId);
              if (!from || !to) return null;
              return (
                <div
                  key={`${t.fromMemberId}-${t.toMemberId}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-hairline bg-paper px-4 py-3"
                >
                  <div className="flex items-center gap-2 text-sm">
                    <MemberAvatar
                      initials={from.initials}
                      color={from.accentColor}
                      size="sm"
                    />
                    <span className="font-medium text-olive">
                      {from.name.split(' ')[0]}
                    </span>
                    <span className="sr-only"> pays </span><ArrowRight aria-hidden="true" className="h-3.5 w-3.5 text-terracotta" />
                    <MemberAvatar
                      initials={to.initials}
                      color={to.accentColor}
                      size="sm"
                    />
                    <span className="font-medium text-olive">
                      {to.name.split(' ')[0]}
                    </span>
                  </div>
                  <span className="font-mono text-base font-semibold tabular-nums text-terracotta-ink">
                    {formatMinorCurrency(t.amountMinor, trip.baseCurrency)}
                  </span>
                  {canPay && (canManage || memberId === t.fromMemberId) && (
                    <Button variant="outline" aria-label={"Mark as Paid: " + from.name + " to " + to.name} disabled={recording} onClick={() => {
                      setPaymentError('');
                      setPending({ transfer: t, id: crypto.randomUUID(), revision: trip.ledgerRevision });
                    }}>Mark as Paid</Button>
                  )}
                </div>
              );
            })}
            {transfers.length === 0 && (
              <div className="flex items-center gap-2 text-sm text-olive">
                <CheckCircle2 className="h-4 w-4 text-sage" />
                All balances are already settled.
              </div>
            )}
          </div>
        </div>
      </Card>

      {pending && <ConfirmDialog title="Record settlement payment" busy={recording}
        onDismiss={() => setPending(null)} description={<>{memberMap.get(pending.transfer.fromMemberId)?.name} paid {memberMap.get(pending.transfer.toMemberId)?.name} {formatMinorCurrency(pending.transfer.amountMinor, trip.baseCurrency)}.</>}>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" disabled={recording} onClick={() => { setPending(null); setPaymentError(''); }}>Cancel</Button>
          <Button variant="terracotta" disabled={recording || !canPay} onClick={() => void record()}>{recording ? 'Recording?' : 'Confirm Payment'}</Button>
        </div>
        {paymentError && <p role="alert" className="mt-2 text-sm text-terracotta-ink">{paymentError}</p>}
      </ConfirmDialog>}
      <Card className="p-5">
        <h2 className="font-display text-lg">Settlement History</h2>
        {!(trip.settlements?.length) ? <p className="mt-2 text-sm text-muted">No payments recorded.</p> :
          <ul className="mt-2 divide-y divide-hairline">
            {[...trip.settlements].sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt)).map((payment) =>
              <li key={payment.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>{memberMap.get(payment.fromMemberId)?.name} paid {memberMap.get(payment.toMemberId)?.name}</span>
                <span className="font-mono">{formatMinorCurrency(payment.amountMinor, trip.baseCurrency)} ? {new Date(payment.paidAt).toLocaleDateString()}</span>
              </li>)}
          </ul>}
      </Card>
      <div id="journey-personal" className="scroll-mt-20"><TravellerRecap trip={trip} memberId={memberId} balances={balances} spending={spending} /></div>

      {/* Earthy-Palette Recharts Analytics */}
      <div id="journey-breakdown" className="scroll-mt-20 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="font-display text-base font-semibold text-olive">
            Category-Wise Breakdown ({trip.baseCurrency})
          </h3>
          <div aria-hidden="true" className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#D8CDBB" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#756B5C' }} />
                <YAxis tick={{ fontSize: 11, fill: '#756B5C' }} />
                <Tooltip />
                <Bar dataKey="amount" radius={[2, 2, 0, 0]}>
                  {categoryData.map((entry) => (
                    <Cell
                      key={entry.rawCategory}
                      fill={
                        EARTHY_CATEGORY_COLORS[entry.rawCategory] ?? '#343F2E'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <SpendingTable title="Category-wise spending" dimension="Category" rows={categoryData} currency={trip.baseCurrency} />
        </Card>

        <Card className="p-5">
          <h3 className="font-display text-base font-semibold text-olive">
            Day-Wise Spending Trend ({trip.baseCurrency})
          </h3>
          <div aria-hidden="true" className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dayData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#D8CDBB" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#756B5C' }} />
                <YAxis tick={{ fontSize: 11, fill: '#756B5C' }} />
                <Tooltip />
                <Legend />
                <Bar
                  name="Daily Spend"
                  dataKey="amount"
                  fill="#B96343"
                  radius={[2, 2, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <SpendingTable title="Daily spending" dimension="Day" rows={dayData} currency={trip.baseCurrency} />
        </Card>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, Card, TravelStamp } from '../../components/ui/Primitives';
import { SpendingTable } from './SpendingTable';
import { summarizeSpending } from '../../domain/spending';
import { formatMinorCurrency } from '../../domain/money';
import type { MemberBalance, Trip } from '../../types/trip';

function exportRecap(name: string, traveller: string, rows: [string, string][]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1040;
  canvas.height = 320 + rows.length * 82;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Image export is unavailable.'));
  ctx.fillStyle = '#F5F0E6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#343F2E';
  ctx.fillRect(0, 0, canvas.width, 230);
  ctx.fillStyle = '#F5F0E6';
  ctx.font = '22px monospace';
  ctx.fillText('TRIPSPLIT  /  JOURNEY WRAPPED', 64, 62);
  ctx.font = 'bold 52px Georgia';
  ctx.fillText(name, 64, 133, 912);
  ctx.font = '25px sans-serif';
  ctx.fillText(traveller, 64, 185, 912);
  ctx.strokeStyle = '#B96343';
  ctx.setLineDash([8, 10]);
  ctx.beginPath();
  ctx.moveTo(0, 253);
  ctx.lineTo(canvas.width, 253);
  ctx.stroke();
  rows.forEach(([label, value], index) => {
    const y = 310 + index * 82;
    ctx.fillStyle = '#B96343';
    ctx.font = '18px monospace';
    ctx.fillText(label.toUpperCase(), 64, y, 912);
    ctx.fillStyle = '#343F2E';
    ctx.font = 'bold 29px Georgia';
    ctx.fillText(value, 64, y + 36, 912);
  });
  return new Promise<void>((resolve, reject) => canvas.toBlob((blob) => {
    if (!blob) { reject(new Error('Could not generate the recap image.')); return; }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tripsplit-wrapped.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    resolve();
  }, 'image/png'));
}

export function TravellerRecap({ trip, memberId, balances, spending }: {
  trip: Trip;
  memberId?: string;
  balances: MemberBalance[];
  spending: ReturnType<typeof summarizeSpending>;
}) {
  const [panel, setPanel] = useState<'personal' | 'wrapped'>('personal');
  const [demoMember, setDemoMember] = useState(trip.members[0]?.id);
  const [error, setError] = useState('');
  const traveller = trip.members.find((member) => member.id === (memberId ?? demoMember));
  const personalSpending = useMemo(() => traveller
    ? summarizeSpending(trip.expenses, trip.members, traveller.id) : null, [trip.expenses, trip.members, traveller]);
  const personal = balances.find((balance) => balance.memberId === traveller?.id);
  if (!traveller || !personal || !personalSpending) return null;
  const { total, biggest, categories, days } = spending;
  const top = balances.reduce<MemberBalance | undefined>((leader, balance) =>
    !leader || balance.paidMinor > leader.paidMinor ? balance : leader, undefined);
  const costliest = [...days].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  const dayCount = Math.max(1, (Date.parse(trip.endDate) - Date.parse(trip.startDate)) / 86_400_000 + 1);
  const money = (value: number) => formatMinorCurrency(value, trip.baseCurrency);
  const wrapped: [string, string][] = [
    ['Total expenditure', money(total)], ['Daily average', money(Math.round(total / dayCount))],
    ['Receipts', String(trip.expenses.length)], ['Biggest expense', biggest ? biggest.title + ' ? ' + money(biggest.amountMinor) : 'No expenses'],
    ['Most expensive day', costliest ? 'Day ' + costliest[0] + ' ? ' + money(costliest[1]) : 'No expenses'],
    ['Top contributor', top?.paidMinor ? (trip.members.find((member) => member.id === top.memberId)?.name ?? '') + ' ? ' + money(top.paidMinor) : 'No contributions'],
    ['Your individual spending', money(personal.consumedMinor)],
    ...[...categories].sort((a, b) => b[1] - a[1]).map(([name, amount]): [string, string] => [name, money(amount)]),
  ];
  const insights: [string, string][] = [
    ['Your expense share', money(personal.consumedMinor)], ['Paid upfront', money(personal.paidMinor)],
    [personal.netMinor < 0 ? 'Outstanding ? You owe' : personal.netMinor > 0 ? 'Outstanding ? To receive' : 'Outstanding ? Settled',
      money(Math.abs(personal.netMinor))],
  ];
  const charts = [
    { title: 'Your spending by category', dimension: 'Category', rows: personalSpending.categories.map(([label, minor]) => ({ label, minor })) },
    { title: 'Your daily spending', dimension: 'Day', rows: personalSpending.days.map(([day, minor]) => ({ label: 'Day ' + day, minor })) },
  ];
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-hairline p-4">
        <Button aria-pressed={panel === 'personal'} variant={panel === 'personal' ? 'primary' : 'outline'} onClick={() => setPanel('personal')}>My Spending</Button>
        <Button aria-pressed={panel === 'wrapped'} variant={panel === 'wrapped' ? 'primary' : 'outline'} onClick={() => setPanel('wrapped')}>Trip Wrapped</Button>
        {!memberId && <select aria-label="Traveller" className="rounded border border-hairline bg-paper p-2 text-sm"
          value={demoMember} onChange={(event) => setDemoMember(event.target.value)}>
          {trip.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-olive p-5 text-paper">
        <div>
          <div className="font-mono text-xs uppercase tracking-widest text-sand-light">{panel === 'wrapped' ? 'Journey Wrapped' : 'Personal Travel Ledger'}</div>
          <h2 className="mt-1 break-words font-display text-2xl">{panel === 'wrapped' ? trip.name : traveller.name}</h2>
          {panel === 'wrapped' && <p className="mt-1 text-sm">{traveller.name} ? {trip.startDate} to {trip.endDate}</p>}
        </div>
        <TravelStamp label={trip.status === 'completed' ? 'Journey Complete' : 'Travel Journal'} sublabel={trip.baseCurrency} tone="sage" />
      </div>
      <dl className="grid gap-3 bg-parchment/50 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {(panel === 'wrapped' ? wrapped : insights).map(([label, value]) => (
          <div className="min-w-0 rounded-sm border border-dashed border-hairline bg-paper p-4" key={label}>
            <dt className="font-mono text-xs uppercase text-muted">{label}</dt>
            <dd className="mt-1 break-words font-display text-lg text-olive">{value}</dd>
          </div>
        ))}
      </dl>
      {panel === 'wrapped' ? (
        <div className="p-4">
          <Button variant="terracotta" onClick={() => {
            setError('');
            void exportRecap(trip.name, traveller.name, wrapped).catch((err: Error) => setError(err.message));
          }}>Download Recap PNG</Button>
          {error && <p role="alert" className="mt-2 text-sm text-terracotta-ink">{error}</p>}
        </div>
      ) : (
        <div className="grid gap-4 p-4 md:grid-cols-2">
          {charts.map(({ title, dimension, rows }) => <div key={title} className="min-w-0">
            <h3 className="font-display text-lg">{title}</h3>
            {rows.length > 0 &&
              <div aria-hidden="true" className="mt-3 h-52"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis hide />
                  <Tooltip formatter={(value) => [money(Number(value)), 'Your share']} />
                  <Bar dataKey="minor" fill="#B96343" />
                </BarChart>
              </ResponsiveContainer></div>}
            <SpendingTable title={title} dimension={dimension} rows={rows} currency={trip.baseCurrency} />
          </div>)}
        </div>
      )}
    </Card>
  );
}

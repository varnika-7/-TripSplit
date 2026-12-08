import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, Card, TravelStamp } from '../../components/ui/Primitives';
import { computeMemberBalances } from '../../domain/balances';
import { formatMinorCurrency } from '../../domain/money';
import { computeExpenseSharesMinor } from '../../domain/splitting';
import type { Trip } from '../../types/trip';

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

export function TravellerRecap({ trip, memberId }: { trip: Trip; memberId?: string }) {
  const [panel, setPanel] = useState<'personal' | 'wrapped'>('personal');
  const [demoMember, setDemoMember] = useState(trip.members[0]?.id);
  const [error, setError] = useState('');
  const traveller = trip.members.find((member) => member.id === (memberId ?? demoMember));
  if (!traveller) return null;
  const balances = computeMemberBalances(trip.members, trip.expenses, trip.settlements);
  const personal = balances.find((balance) => balance.memberId === traveller.id)!;
  const personalCategories = new Map<string, number>();
  const personalDays = new Map<number, number>();
  const categories = new Map<string, number>();
  const days = new Map<number, number>();
  let total = 0;
  let biggest = trip.expenses[0];
  for (const expense of trip.expenses) {
    const share = computeExpenseSharesMinor(expense, trip.members)[traveller.id] ?? 0;
    if (share) {
      personalCategories.set(expense.category, (personalCategories.get(expense.category) ?? 0) + share);
      personalDays.set(expense.dayNumber, (personalDays.get(expense.dayNumber) ?? 0) + share);
    }
    categories.set(expense.category, (categories.get(expense.category) ?? 0) + expense.amountMinor);
    days.set(expense.dayNumber, (days.get(expense.dayNumber) ?? 0) + expense.amountMinor);
    total += expense.amountMinor;
    if (!biggest || expense.amountMinor > biggest.amountMinor) biggest = expense;
  }
  const top = [...balances].sort((a, b) => b.paidMinor - a.paidMinor)[0];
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
    { title: 'Your spending by category', rows: [...personalCategories].map(([label, amount]) => ({ label, amount })) },
    { title: 'Your daily spending', rows: [...personalDays].sort((a, b) => a[0] - b[0]).map(([day, amount]) => ({ label: 'Day ' + day, amount })) },
  ];
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-hairline p-4">
        <Button variant={panel === 'personal' ? 'primary' : 'outline'} onClick={() => setPanel('personal')}>My Spending</Button>
        <Button variant={panel === 'wrapped' ? 'primary' : 'outline'} onClick={() => setPanel('wrapped')}>Trip Wrapped</Button>
        {!memberId && <select aria-label="Traveller" className="rounded border border-hairline bg-paper p-2 text-sm"
          value={demoMember} onChange={(event) => setDemoMember(event.target.value)}>
          {trip.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-olive p-5 text-paper">
        <div>
          <div className="font-mono text-xs uppercase tracking-widest text-sand">{panel === 'wrapped' ? 'Journey Wrapped' : 'Personal Travel Ledger'}</div>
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
          {charts.map(({title, rows}) => <div key={title} className="min-w-0">
            <h3 className="font-display text-lg">{title}</h3>
            {!rows.length ? <p className="mt-2 text-sm text-muted">No personal spending recorded.</p> :
              <div className="mt-3 h-52"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis hide />
                  <Tooltip formatter={(value) => [money(Number(value)), 'Your share']} />
                  <Bar dataKey="amount" fill="#B96343" />
                </BarChart>
              </ResponsiveContainer></div>}
          </div>)}
        </div>
      )}
    </Card>
  );
}

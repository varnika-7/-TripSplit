import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Settings } from 'lucide-react';
import { Button, Card } from '../../components/ui/Primitives';
import { computeMemberBalances } from '../../domain/balances';
import { formatMinorCurrency } from '../../domain/money';
import type { TripManagementAction } from '../../services/tripService';
import type { CurrencyCode, Trip, TripDetails } from '../../types/trip';

const labels: Record<TripManagementAction, string> = {
  archive: 'Archive Trip', restore: 'Restore Trip', transfer: 'Transfer Ownership', leave: 'Leave Trip', delete: 'Delete Trip',
};
const input = 'mt-1 block w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive';
const getDetails = ({ name, origin, destination, description, startDate, endDate, baseCurrency }: Trip): TripDetails =>
  ({ name, origin, destination, description: description ?? '', startDate, endDate, baseCurrency });

export function TripManagement({
  trip, isOwner, memberId, connected, pendingCount, onEdit, onAct,
}: {
  trip: Trip;
  isOwner: boolean;
  memberId?: string;
  connected: boolean;
  pendingCount: number;
  onEdit: (baseTrip: Trip, details: TripDetails) => Promise<void>;
  onAct: (baseTrip: Trip, action: TripManagementAction, memberId?: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [editBase, setEditBase] = useState<Trip | null>(null);
  const [details, setDetails] = useState(getDetails(trip));
  const [confirm, setConfirm] = useState<{ action: TripManagementAction; base: Trip } | null>(null);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const archived = Boolean(trip.archivedAt);
  const owner = trip.members.find((member) => member.userId && member.userId === trip.ownerId);
  const candidates = trip.members.filter((member) => member.status === 'active' && member.userId && member.userId !== trip.ownerId);
  const balances = computeMemberBalances(trip.members, trip.expenses, trip.settlements);
  const outstanding = balances.reduce((sum, balance) => sum + Math.max(balance.netMinor, 0), 0);
  const ownBalance = balances.find((balance) => balance.memberId === memberId)?.netMinor ?? 0;
  const blockedByDrafts = confirm && ['archive', 'leave', 'delete'].includes(confirm.action) && pendingCount > 0;
  const blockedByBalance = confirm?.action === 'leave' && ownBalance !== 0;

  useEffect(() => {
    if (confirm && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [confirm]);

  const run = async (operation: () => Promise<void>, onSuccess: () => void) => {
    if (!connected || busy) return;
    setBusy(true);
    setError('');
    try {
      await operation();
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!editBase || !isOwner || archived) return;
    const clean = { ...details, name: details.name.trim(), origin: details.origin.trim(), destination: details.destination.trim() };
    if (!clean.name || !clean.origin || !clean.destination || clean.endDate < clean.startDate) {
      setError('Enter the trip name, origin, destination, and valid dates.');
      return;
    }
    void run(() => onEdit(editBase, clean), () => setEditBase(null));
  };

  const ask = (action: TripManagementAction) => {
    setError('');
    setTarget('');
    setConfirm({ action, base: trip });
  };
  const close = () => { setConfirm(null); setError(''); };

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" aria-expanded={open} onClick={() => { setOpen(!open); setError(''); }}>
        <Settings className="h-4 w-4" /> Trip Settings
      </Button>
      {archived && <span className="text-sm text-muted">Archived ? Read-only until restored</span>}
    </div>
    {open && <Card className="space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="font-display text-lg text-olive">Trip Management</h2>
        {owner && <p className="text-sm text-muted">Owner ? {owner.name}</p>}
        {!connected && <p className="text-sm text-muted">Reconnect to change trip settings.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {isOwner && !archived && <>
          <Button variant="outline" disabled={!connected || busy} onClick={() => { setDetails(getDetails(trip)); setEditBase(trip); setError(''); }}>Edit Trip</Button>
          <Button variant="outline" disabled={!connected || busy || trip.status !== 'completed'} onClick={() => ask('archive')}>Archive Trip</Button>
          {candidates.length > 0 && <Button variant="outline" disabled={!connected || busy} onClick={() => ask('transfer')}>Transfer Ownership</Button>}
        </>}
        {isOwner && archived && <Button variant="outline" disabled={!connected || busy} onClick={() => ask('restore')}>Restore Trip</Button>}
        {isOwner && <Button variant="terracotta" disabled={!connected || busy} onClick={() => ask('delete')}>Delete Trip</Button>}
        {!isOwner && memberId && <Button variant="outline" disabled={!connected || busy || archived} onClick={() => ask('leave')}>Leave Trip</Button>}
      </div>
      {isOwner && !archived && <p className="text-xs text-muted">
        {trip.status !== 'completed' && 'Close the trip in Journey Summary before archiving. '}
        Transfer ownership to another active traveller before leaving.
      </p>}
      {isOwner && editBase && !archived && <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        {(['name', 'origin', 'destination'] as const).map((key) => <label key={key} className="text-xs capitalize text-muted">
          {key === 'name' ? 'Trip name' : key}
          <input required maxLength={120} className={input} value={details[key]}
            onChange={(event) => setDetails({ ...details, [key]: event.target.value })} />
        </label>)}
        <label className="text-xs text-muted">Base currency
          <select className={input} value={details.baseCurrency} disabled={Boolean(trip.expenses.length || trip.settlements?.length)}
            onChange={(event) => setDetails({ ...details, baseCurrency: event.target.value as CurrencyCode })}>
            {['INR', 'USD', 'EUR', 'GBP'].map((code) => <option key={code}>{code}</option>)}
          </select>
        </label>
        {(['startDate', 'endDate'] as const).map((key) => <label key={key} className="text-xs text-muted">
          {key === 'startDate' ? 'Start date' : 'End date'}
          <input required type="date" min={key === 'endDate' ? details.startDate : undefined} className={input} value={details[key]}
            onChange={(event) => setDetails({ ...details, [key]: event.target.value })} />
        </label>)}
        <label className="text-xs text-muted sm:col-span-2">Description
          <textarea rows={3} maxLength={2000} className={input} value={details.description}
            onChange={(event) => setDetails({ ...details, description: event.target.value })} />
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => { setEditBase(null); setError(''); }}>Cancel</Button>
          <Button type="submit" disabled={busy || !connected}>{busy ? 'Saving?' : 'Save Trip'}</Button>
        </div>
      </form>}
      {!confirm && error && <p role="alert" className="text-sm text-terracotta-ink">{error}</p>}
    </Card>}
    {confirm && <dialog ref={dialog} aria-labelledby="trip-action-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-md border border-hairline bg-paper p-5 text-olive shadow-paper backdrop:bg-olive/55"
      onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
      <h2 id="trip-action-title" className="font-display text-xl">{labels[confirm.action]}</h2>
      <p className="mt-2 text-sm"><strong className="break-words">{trip.name}</strong></p>
      <p className="mt-2 text-sm text-muted">
        {confirm.action === 'delete' && 'This permanently deletes the trip for every member, including receipts, splits, payments, invitations, and itinerary. It cannot be undone.'}
        {confirm.action === 'leave' && 'The trip will leave your dashboard. Your past expenses and payments stay in the ledger.'}
        {confirm.action === 'archive' && 'The trip moves to Archived Trips and stays read-only. Spending insights and Trip Wrapped remain available.'}
        {confirm.action === 'restore' && 'The trip returns to Active Trips as a completed trip.'}
        {confirm.action === 'transfer' && 'The selected traveller becomes the owner. You remain in the trip.'}
      </p>
      {confirm.action === 'delete' && <p className="mt-2 text-sm text-terracotta-ink">
        {outstanding > 0 ? 'Outstanding balances total ' + formatMinorCurrency(outstanding, trip.baseCurrency) + '. Deletion removes these records.' : 'No outstanding balances.'}
      </p>}
      {['archive', 'delete', 'leave'].includes(confirm.action) && <p className="mt-2 text-sm text-muted">
        {pendingCount ? 'Sync the ' + pendingCount + ' pending receipt(s) on this device first.' : 'No pending receipts on this device. Check any other device where you logged expenses offline.'}
      </p>}
      {blockedByBalance && <p className="mt-2 text-sm text-terracotta-ink">Settle your outstanding balance before leaving.</p>}
      {confirm.action === 'transfer' && <label className="mt-3 block text-xs text-muted">New owner
        <select className={input} value={target} onChange={(event) => setTarget(event.target.value)}>
          <option value="">Choose an active traveller</option>
          {candidates.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
      </label>}
      {error && <p role="alert" className="mt-3 text-sm text-terracotta-ink">{error}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={close}>Cancel</Button>
        <Button variant={confirm.action === 'delete' ? 'terracotta' : 'primary'}
          disabled={busy || !connected || Boolean(blockedByDrafts || blockedByBalance) || (confirm.action === 'transfer' && !target)}
          onClick={() => void run(() => onAct(confirm.base, confirm.action, target || undefined), close)}>
          {busy ? 'Saving?' : labels[confirm.action]}
        </Button>
      </div>
    </dialog>}
  </div>;
}

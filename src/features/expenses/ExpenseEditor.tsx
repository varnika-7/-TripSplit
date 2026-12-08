import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Lock, ShieldAlert, X } from 'lucide-react';
import { Button, Card } from '../../components/ui/Primitives';
import { analyzeExpenseDraft, type ExpenseDraft } from '../../domain/expenseDraft';
import { formatMinorCurrency, getCurrencySymbol } from '../../domain/money';
import { errorMessage } from '../../lib/errors';
import type { Expense, Trip } from '../../types/trip';
import { EXPENSE_CATEGORIES, SPLIT_MODES } from './expenseLabels';

const fieldLabel = 'mb-1 block font-mono text-[10px] uppercase text-muted';
const fieldInput = 'w-full min-w-0 rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive';

function toggleId(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}

export function ExpenseEditor({ initial, trip, busy, canSave, canOverride, onClose, onSave }: {
  initial: ExpenseDraft;
  trip: Trip;
  busy: boolean;
  canSave: boolean;
  canOverride: boolean;
  onClose: () => void;
  onSave: (expense: Expense, shares: Record<string, number>) => Promise<void>;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');
  const titleField = useRef<HTMLInputElement>(null);
  useEffect(() => { titleField.current?.focus(); }, []);
  const { participantRows, preview, validation } = useMemo(
    () => analyzeExpenseDraft(draft, trip.members, trip.startDate, canOverride),
    [draft, trip.members, trip.startDate, canOverride],
  );

  function update<K extends keyof ExpenseDraft>(key: K, value: ExpenseDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function toggleOverride(id: string) {
    setDraft((current) => ({
      ...current,
      overrideIds: toggleId(current.overrideIds, id),
      selectedIds: current.selectedIds.includes(id) ? current.selectedIds : [...current.selectedIds, id],
    }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canSave) return;
    if (!validation.ok) {
      setError(validation.message);
      return;
    }
    setError('');
    try { await onSave(validation.expense, validation.shares); }
    catch (failure) { setError(errorMessage(failure)); }
  }

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between border-b border-hairline pb-3">
        <h2 className="font-display text-lg font-semibold text-olive">{initial.original ? 'Edit Receipt' : 'Record New Receipt'}</h2>
        <button type="button" aria-label="Close expense form" disabled={busy} onClick={onClose}
          className="grid min-h-10 min-w-10 place-items-center text-muted hover:text-olive"><X className="h-4 w-4" /></button>
      </div>
      <form id="expense-editor" onSubmit={(event) => void submit(event)} aria-busy={busy} className="mt-4 space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="expense-title" className={fieldLabel}>Expense Title</label>
            <input id="expense-title" ref={titleField} required value={draft.title} onChange={(event) => update('title', event.target.value)}
              placeholder="e.g. Station cab, group dinner, hotel booking" className={fieldInput} />
          </div>
          <div>
            <label htmlFor="expense-amount" className={fieldLabel}>Amount ({getCurrencySymbol(trip.baseCurrency)})</label>
            <input id="expense-amount" type="number" inputMode="decimal" step="0.01" min="0.01" required
              value={draft.amount} onChange={(event) => update('amount', event.target.value)} placeholder="0.00" className={fieldInput + ' font-mono'} />
          </div>
          <div>
            <label htmlFor="expense-category" className={fieldLabel}>Category</label>
            <select id="expense-category" value={draft.category} className={fieldInput} onChange={({ target }) => {
              const category = EXPENSE_CATEGORIES.find(({ id }) => id === target.value);
              if (category) update('category', category.id);
            }}>
              {EXPENSE_CATEGORIES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="expense-paid-by" className={fieldLabel}>Paid By</label>
            <select id="expense-paid-by" value={draft.payerId} onChange={(event) => update('payerId', event.target.value)} className={fieldInput}>
              {!draft.payerId && <option value="">Choose a traveller</option>}
              {trip.members.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="expense-date" className={fieldLabel}>Date &amp; Time</label>
            <input id="expense-date" type="datetime-local" required value={draft.localDate} onChange={(event) => update('localDate', event.target.value)}
              className={fieldInput + ' font-mono'} />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-y border-dashed border-hairline py-3">
          <div role="group" aria-label="Split mode" className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase text-muted">Split Mode:</span>
            {SPLIT_MODES.map(({ id, label }) => (
              <Button key={id} className={id === 'percentage' ? '' : 'px-3 py-1 text-xs'} aria-pressed={draft.splitType === id}
                variant={draft.splitType === id ? 'primary' : 'outline'}
                onClick={() => setDraft((current) => current.splitType === id ? current : { ...current, splitType: id, shareInputs: {} })}>
                {label}
              </Button>
            ))}
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-olive">
            <input type="checkbox" checked={draft.isFixedCost} onChange={(event) => update('isFixedCost', event.target.checked)} className="accent-olive" />
            <Lock className="h-3.5 w-3.5 text-terracotta" /> Fixed / Upfront Cost (pre-booked)
          </label>
        </div>

        <fieldset className="min-w-0">
          <legend className="mb-2 font-mono text-[10px] uppercase tracking-wider text-muted">Participants</legend>
          <div className="mb-2 flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => update('selectedIds', participantRows.filter(({ eligible }) => eligible).map(({ member }) => member.id))}>Select All</Button>
            <Button variant="ghost" onClick={() => update('selectedIds', [])}>Deselect All</Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {participantRows.map(({ member: { id, name }, inWindow, overridden, eligible, selected }) => {
              const share = preview?.[id];
              const percentage = draft.splitType === 'percentage';
              const overrideLabel = overridden ? 'Admin Override ON' : 'Override Include';
              return (
                <div key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-xs">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={selected} disabled={!eligible} onChange={() => update('selectedIds', toggleId(draft.selectedIds, id))}
                      className="accent-olive" />
                    <span className="font-medium text-olive">{name}</span>
                    {!inWindow && <span className="font-mono text-[10px] text-terracotta-ink">(Outside join/leave window)</span>}
                  </label>
                  {!inWindow && canOverride && (
                    <Button variant={overridden ? 'terracotta' : 'outline'} className="px-2 py-1 font-mono text-[10px]"
                      aria-pressed={overridden} aria-label={overrideLabel + ' for ' + name} onClick={() => toggleOverride(id)}>
                      {overrideLabel}
                    </Button>
                  )}
                  {draft.splitType !== 'equal' && selected && (
                    <input type="number" inputMode="decimal" step="0.01" min="0" max={percentage ? 100 : undefined}
                      aria-label={name + (percentage ? ' percentage' : ' exact share')} placeholder={percentage ? '0.00%' : '0.00'}
                      value={draft.shareInputs[id] ?? ''} onChange={(event) => update('shareInputs', { ...draft.shareInputs, [id]: event.target.value })}
                      className="w-24 rounded-sm border border-hairline bg-paper px-2 py-1 font-mono text-xs text-olive outline-none focus:border-olive" />
                  )}
                  {selected && share !== undefined && <span className="font-mono text-xs text-olive">{formatMinorCurrency(share, trip.baseCurrency)}</span>}
                </div>
              );
            })}
          </div>
        </fieldset>
        {error && <p role="alert" className="flex items-center gap-2 rounded-sm border border-terracotta/50 bg-terracotta/10 px-3 py-2 text-xs text-terracotta-ink">
          <ShieldAlert className="h-4 w-4 shrink-0" /> {error}
        </p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !canSave}>{busy ? 'Saving…' : 'Save to Ledger'}</Button>
        </div>
      </form>
    </Card>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Receipt } from 'lucide-react';
import { Button, Card } from '../../components/ui/Primitives';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { localDateTime } from '../../domain/dates';
import { createExpenseDraft, type ExpenseDraft } from '../../domain/expenseDraft';
import { formatMinorCurrency } from '../../domain/money';
import { errorMessage } from '../../lib/errors';
import type { PendingExpense } from '../../services/offlineStore';
import type { Expense, ExpenseCategory, Trip } from '../../types/trip';
import { ExpenseEditor } from './ExpenseEditor';
import { ExpenseReceipt } from './ExpenseReceipt';
import { EXPENSE_CATEGORIES } from './expenseLabels';

type CategoryFilter = ExpenseCategory | 'all';
const FILTERS = [{ id: 'all' as const, label: 'All' }, ...EXPENSE_CATEGORIES];
const dateFormat: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' };

function groupExpenses(expenses: Expense[], category: CategoryFilter) {
  const groups = new Map<string, Expense[]>();
  const sorted = expenses.filter((expense) => category === 'all' || expense.category === category)
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  for (const expense of sorted) {
    const date = expense.occurredOn ?? localDateTime(expense.occurredAt).slice(0, 10);
    const group = groups.get(date);
    if (group) group.push(expense);
    else groups.set(date, [expense]);
  }
  return [...groups];
}

export function ExpensesTab({
  trip, canEdit, canEditExisting, pending, syncing, onRetryPending, canOverride, onSaveExpense, onDeleteExpense,
}: {
  trip: Trip;
  canEdit: boolean;
  canEditExisting: boolean;
  pending: PendingExpense[];
  syncing: boolean;
  onRetryPending: (draft: PendingExpense) => Promise<void>;
  canOverride: boolean;
  onSaveExpense: (expense: Expense, shares: Record<string, number>) => Promise<void>;
  onDeleteExpense: (expense: Expense) => Promise<void>;
}) {
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [editor, setEditor] = useState<ExpenseDraft>();
  const [deleting, setDeleting] = useState<Expense>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const editorTrigger = useRef<HTMLElement>();
  const heading = useRef<HTMLHeadingElement>(null);
  const memberMap = useMemo(() => new Map(trip.members.map((member) => [member.id, member])), [trip.members]);
  const grouped = useMemo(() => groupExpenses(trip.expenses, category), [trip.expenses, category]);
  const canChangeLedger = canEdit && canEditExisting;

  useEffect(() => {
    if (editor || !editorTrigger.current) return;
    const trigger = editorTrigger.current;
    editorTrigger.current = undefined;
    if (trigger.isConnected && !trigger.matches(':disabled')) trigger.focus();
    else heading.current?.focus();
  }, [editor]);

  function openEditor(expense?: Expense) {
    if (!editor && document.activeElement instanceof HTMLElement) editorTrigger.current = document.activeElement;
    setEditor(createExpenseDraft(trip.members, expense?.id ?? crypto.randomUUID(), new Date().toISOString(), expense));
  }

  async function saveExpense(expense: Expense, shares: Record<string, number>) {
    setBusy(true);
    try {
      await onSaveExpense(expense, shares);
      setEditor(undefined);
    } finally { setBusy(false); }
  }

  function closeDelete() {
    setDeleting(undefined);
    setError('');
  }

  async function deleteExpense(expense: Expense) {
    if (busy || !canChangeLedger) return;
    setBusy(true);
    setError('');
    try {
      await onDeleteExpense(expense);
      if (editor?.id === expense.id) setEditor(undefined);
      closeDelete();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Chronological Expense Ledger</div>
          <h1 ref={heading} tabIndex={-1} className="mt-1 font-display text-2xl font-semibold text-olive sm:text-3xl">Receipts &amp; Shared Costs</h1>
        </div>
        <Button variant="terracotta" disabled={!canEdit || busy} aria-expanded={Boolean(editor)} aria-controls={editor ? 'expense-editor' : undefined}
          onClick={() => openEditor()} className="text-xs"><Plus className="h-4 w-4" /> Add Expense</Button>
      </div>

      {pending.length > 0 && <Card className="p-4">
        <h2 className="font-display text-lg">Pending Receipts</h2>
        <ul className="divide-y divide-hairline">
          {pending.map((draft) => <li key={draft.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <div>
              <p>{draft.expense.title} · {formatMinorCurrency(draft.expense.amountMinor, trip.baseCurrency)}</p>
              <p className="text-muted">{draft.error ?? (syncing ? 'Syncing…' : 'Saved on this device')}</p>
            </div>
            {draft.error && <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={!canEdit || syncing || busy} onClick={() => openEditor(draft.expense)}>Review Receipt</Button>
              <Button variant="ghost" disabled={!canEditExisting || syncing || busy} onClick={() => {
                void onRetryPending(draft).catch((failure: unknown) => setError(errorMessage(failure)));
              }}>Retry</Button>
            </div>}
          </li>)}
        </ul>
      </Card>}

      <div role="group" aria-label="Filter receipts by category" className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)}
            className={`rounded-sm border px-3 py-1 font-mono text-[11px] uppercase tracking-wider transition ${category === id
              ? 'border-olive bg-olive text-paper' : 'border-hairline bg-paper text-muted hover:text-olive'}`}>{label}</button>
        ))}
      </div>

      {editor && <ExpenseEditor key={editor.id} initial={editor} trip={trip} busy={busy} canOverride={canOverride}
        canSave={canEdit && (editor.original?.version === undefined || canEditExisting)}
        onClose={() => setEditor(undefined)} onSave={saveExpense} />}

      {!deleting && error && <p role="alert" className="text-sm text-terracotta-ink">{error}</p>}
      {deleting && <ConfirmDialog title="Delete receipt" description={deleting.title} busy={busy} onDismiss={closeDelete} fallbackFocus={heading}>
        {error && <p role="alert" className="mt-2 text-sm text-terracotta-ink">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={closeDelete}>Cancel</Button>
          <Button variant="terracotta" disabled={busy || !canChangeLedger} onClick={() => void deleteExpense(deleting)}>Confirm Delete</Button>
        </div>
      </ConfirmDialog>}

      {!grouped.length ? (
        <Card className="p-10 text-center">
          <Receipt className="mx-auto h-7 w-7 text-muted" />
          <h2 className="mt-3 font-display text-lg font-semibold text-olive">No expenses in this category</h2>
          <p className="mt-1 text-sm text-muted">Switch category filters or add a new receipt above.</p>
        </Card>
      ) : (
        <div className="space-y-8">
          {grouped.map(([date, expenses]) => (
            <section key={date} className="space-y-3">
              <div className="flex items-center gap-3">
                <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-olive">
                  <time dateTime={date}>{new Date(date + 'T12:00').toLocaleDateString('en-IN', dateFormat)}</time>
                </h2>
                <div className="h-px flex-1 bg-hairline" />
                <span className="font-mono text-xs text-muted">{expenses.length} {expenses.length === 1 ? 'receipt' : 'receipts'}</span>
              </div>
              {expenses.map((expense) => <ExpenseReceipt key={expense.id} expense={expense} currency={trip.baseCurrency}
                members={trip.members} memberMap={memberMap} busy={busy}
                onEdit={canChangeLedger ? () => openEditor(expense) : undefined}
                onDelete={canChangeLedger ? () => { setError(''); setDeleting(expense); } : undefined} />)}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

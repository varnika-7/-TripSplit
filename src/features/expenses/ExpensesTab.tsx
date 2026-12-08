import React from 'react';
import {
  AlertCircle,
  Lock,
  Plus,
  Pencil,
  Trash2,
  Receipt,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  Expense,
  ExpenseCategory,
  SplitType,
  Trip,
} from '../../types/trip';
import { formatMinorCurrency, getCurrencySymbol, minorToDecimal, parseMinorCurrency } from '../../domain/money';
import {
  isMemberEligibleByDate,
  resolveExpenseParticipants,
} from '../../domain/eligibility';
import type { PendingExpense } from '../../services/offlineStore';
import { localDateTime, tripDay } from '../../domain/dates';
import { allocateEqualShares, allocateExactShares, allocatePercentages, computeExpenseSharesMinor } from '../../domain/splitting';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Badge, Button, Card } from '../../components/ui/Primitives';

const CATEGORY_LABELS: Record<ExpenseCategory | 'all', string> = {
  all: 'All',
  stay: 'Stay',
  food: 'Food',
  transport: 'Transport',
  activities: 'Activities',
  shopping: 'Shopping',
  other: 'Other',
};

export function ExpensesTab({
  trip,
  canEdit,
  canEditExisting = true,
  pending = [],
  syncing = false,
  onRetryPending,
  canOverride,
  onSaveExpense,
  onDeleteExpense,
}: {
  trip: Trip;
  canEdit: boolean;
  canEditExisting?: boolean;
  pending?: PendingExpense[];
  syncing?: boolean;
  onRetryPending?: (draft: PendingExpense) => Promise<void>;
  canOverride: boolean;
  onSaveExpense: (expense: Expense) => Promise<void>;
  onDeleteExpense: (expense: Expense) => Promise<void>;
}) {
  const [selectedCategory, setSelectedCategory] = React.useState<
    ExpenseCategory | 'all'
  >('all');
  const [showAdd, setShowAdd] = React.useState(false);

  // Add Expense Form State
  const [draftDate, setDraftDate] = React.useState('');
  const [draftId, setDraftId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [amountMajor, setAmountMajor] = React.useState('');
  const [category, setCategory] = React.useState<ExpenseCategory>('food');
  const [occurredAt, setOccurredAt] = React.useState(`${trip.startDate}T14:00`);

  const [paidById, setPaidById] = React.useState(trip.members[0]?.id ?? '');
  const [splitType, setSplitType] = React.useState<SplitType>('equal');
  const [isFixedCost, setIsFixedCost] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<string[]>(
    trip.members.map((m) => m.id)
  );
  const [overrideIds, setOverrideIds] = React.useState<string[]>([]);
  const [exactMajorInputs, setExactMajorInputs] = React.useState<
    Record<string, string>
  >({});
  const [notes, setNotes] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);

  const [editing, setEditing] = React.useState<Expense | null>(null);
  const [deleting, setDeleting] = React.useState<Expense | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState('');
  const formTrigger = React.useRef<HTMLElement>();
  const titleField = React.useRef<HTMLInputElement>(null);
  const heading = React.useRef<HTMLHeadingElement>(null);
  const closeForm = () => {
    setShowAdd(false);
    if (formTrigger.current?.isConnected) formTrigger.current.focus();
    else heading.current?.focus();
  };
  const memberMap = React.useMemo(() => new Map(trip.members.map((member) => [member.id, member])), [trip.members]);
  const expenseDate = localDateTime(draftDate) === occurredAt ? draftDate : occurredAt;
  const isSelectedAndEligible = (id: string) => {
    const member = memberMap.get(id);
    return Boolean(member && (
      isMemberEligibleByDate(member, expenseDate) ||
      overrideIds.includes(id) ||
      (editing?.savedSharesMinor && editing.occurredAt === expenseDate && editing.participantIds.includes(id))
    ));
  };

  const openForm = (expense: Expense | null) => {
    if (!showAdd && document.activeElement instanceof HTMLElement) formTrigger.current = document.activeElement;
    const originalDate = expense?.occurredAt ?? new Date().toISOString();
    const date = localDateTime(originalDate);
    setDraftDate(originalDate);
    setDraftId(expense?.id ?? crypto.randomUUID());
    setEditing(expense);
    setTitle(expense?.title ?? '');
    setAmountMajor(expense ? minorToDecimal(expense.amountMinor) : '');
    setCategory(expense?.category ?? 'food');
    setOccurredAt(date);
    setPaidById(expense?.paidByMemberId ?? trip.members.find((member) => member.status === 'active')?.id ?? '');
    setSplitType(expense?.splitType ?? 'equal');
    setIsFixedCost(expense?.isFixedCost ?? false);
    setSelectedIds(expense?.participantIds ?? trip.members.filter((member) => isMemberEligibleByDate(member, originalDate)).map((member) => member.id));
    setOverrideIds(expense?.adminOverrideIds ?? []);
    setExactMajorInputs(Object.fromEntries(
      Object.entries(expense?.percentageBasisPoints ?? expense?.exactSharesMinor ?? {}).map(([id, amount]) => [id, minorToDecimal(amount)])
    ));
    setNotes(expense?.notes ?? '');
    setFormError(null);
    setShowAdd(true);
  };

  React.useEffect(() => { if (showAdd) titleField.current?.focus(); }, [showAdd, draftId]);
  const totalMinorInput = parseMinorCurrency(amountMajor);

  const participants = selectedIds.filter(isSelectedAndEligible);
  const enteredShares = Object.fromEntries(participants.flatMap((id) => {
    const amount = parseMinorCurrency(exactMajorInputs[id] ?? '');
    return amount === null ? [] : [[id, amount]];
  }));
  const percentageShares = splitType === 'percentage' && totalMinorInput !== null
    ? allocatePercentages(totalMinorInput, participants, enteredShares) : null;
  const preview = splitType === 'percentage' ? percentageShares :
    totalMinorInput === null ? null :
    splitType === 'exact' ? enteredShares :
    allocateEqualShares(totalMinorInput, participants);

  // Group expenses by calendar date
  const groupedByDate = React.useMemo(() => {
    const map = new Map<string, Expense[]>();
    const sorted = trip.expenses.filter((expense) =>
      selectedCategory === 'all' || expense.category === selectedCategory
    ).sort(
      (a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)
    );
    for (const exp of sorted) {
      const dateKey = exp.occurredOn ?? localDateTime(exp.occurredAt).slice(0, 10);
      const list = map.get(dateKey) ?? [];
      list.push(exp);
      map.set(dateKey, list);
    }
    return Array.from(map.entries());
  }, [trip.expenses, selectedCategory]);

  const toggleParticipant = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const toggleOverride = (id: string) => {
    setOverrideIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const changeSplitType = (type: SplitType) => {
    if (type === splitType) return;
    setSplitType(type);
    setExactMajorInputs({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !canEdit || (editing?.version !== undefined && !canEditExisting)) return;
    setFormError(null);
    if (!title.trim() || !totalMinorInput || !paidById || !localDateTime(expenseDate)) {
      setFormError('Enter a title, positive amount, payer, and valid date.');
      return;
    }
    if (participants.length === 0) {
      setFormError('Select at least one eligible participant.');
      return;
    }

    let exactSharesMinor: Record<string, number> | undefined;
    if (splitType === 'exact') {
      const shares = allocateExactShares(totalMinorInput, participants, enteredShares);
      if (!shares) {
        setFormError('Exact shares must add up to the expense amount.');
        return;
      }
      exactSharesMinor = shares;
    }

    if (splitType === 'percentage' && !percentageShares) {
      setFormError('Enter a percentage for each participant that adds up to 100%.');
      return;
    }

    const expense: Expense = {
      id: draftId,
      version: editing?.version,
      title: title.trim(),
      amountMinor: totalMinorInput,
      category,
      occurredAt: new Date(expenseDate).toISOString(),
      occurredOn: editing?.occurredAt === expenseDate ? editing.occurredOn : occurredAt.slice(0, 10),
      dayNumber: editing && editing.occurredAt === expenseDate ? editing.dayNumber : tripDay(trip.startDate, expenseDate),
      paidByMemberId: paidById,
      splitType,
      isFixedCost,
      participantIds: participants,
      exactSharesMinor,
      percentageBasisPoints: splitType === 'percentage' ? enteredShares : undefined,
      adminOverrideIds: overrideIds.filter((id) => participants.includes(id)),
      notes: notes.trim() || undefined,
    };

    setBusy(true);
    try {
      await onSaveExpense(expense);
      closeForm();
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (expense: Expense) => {
    if (busy || !canEdit || !canEditExisting) return;
    setDeleteError('');
    setBusy(true);
    try {
      await onDeleteExpense(expense);
      if (editing?.id === expense.id) closeForm();
      setDeleting(null);
    } catch (error) {
      setDeleteError((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
            Chronological Expense Ledger
          </div>
          <h1 ref={heading} tabIndex={-1} className="mt-1 font-display text-2xl font-semibold text-olive sm:text-3xl">
            Receipts &amp; Shared Costs
          </h1>
        </div>
        <Button
          variant="terracotta"
          disabled={!canEdit || busy}
          aria-expanded={showAdd}
          onClick={() => openForm(null)}
          className="text-xs"
        >
          <Plus className="h-4 w-4" />
          Add Expense
        </Button>
      </div>

      {pending.length > 0 && <Card className="p-4">
        <h2 className="font-display text-lg">Pending Receipts</h2>
        <ul className="divide-y divide-hairline">
          {pending.map((draft) => <li key={draft.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <div>
              <p>{draft.expense.title} ? {formatMinorCurrency(draft.expense.amountMinor, trip.baseCurrency)}</p>
              <p className="text-muted">{draft.error ?? (syncing ? 'Syncing?' : 'Saved on this device')}</p>
            </div>
            {draft.error && <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={!canEdit || syncing} onClick={() => openForm(draft.expense)}>Review Receipt</Button>
              <Button variant="ghost" disabled={!canEditExisting || syncing} onClick={() => {
                void onRetryPending?.(draft).catch((err: Error) => setDeleteError(err.message));
              }}>Retry</Button>
            </div>}
          </li>)}
        </ul>
      </Card>}
      {/* Category Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(Object.keys(CATEGORY_LABELS) as (ExpenseCategory | 'all')[]).map(
          (cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={selectedCategory === cat}
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-sm border px-3 py-1 font-mono text-[11px] uppercase tracking-wider transition ${
                selectedCategory === cat
                  ? 'border-olive bg-olive text-paper'
                  : 'border-hairline bg-paper text-muted hover:text-olive'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          )
        )}
      </div>

      {/* Add Expense Receipt Drawer */}
      {showAdd && (
        <Card className="p-6">
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <h2 className="font-display text-lg font-semibold text-olive">
              {editing ? 'Edit Receipt' : 'Record New Receipt'}
            </h2>
            <button
              type="button"
              aria-label="Close expense form"
              onClick={closeForm}
              className="grid min-h-10 min-w-10 place-items-center text-muted hover:text-olive"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="expense-title" className="mb-1 block font-mono text-[10px] uppercase text-muted">
                  Expense Title
                </label>
                <input id="expense-title" ref={titleField}
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Station cab, group dinner, hotel booking"
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
                />
              </div>

              <div>
                <label htmlFor="expense-amount" className="mb-1 block font-mono text-[10px] uppercase text-muted">
                  Amount ({getCurrencySymbol(trip.baseCurrency)})
                </label>
                <input id="expense-amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  required
                  value={amountMajor}
                  onChange={(e) => setAmountMajor(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 font-mono text-sm text-olive outline-none focus:border-olive"
                />
              </div>

              <div>
                <label htmlFor="expense-category" className="mb-1 block font-mono text-[10px] uppercase text-muted">
                  Category
                </label>
                <select id="expense-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
                >
                  {(['stay', 'food', 'transport', 'activities', 'shopping', 'other'] as ExpenseCategory[]).map(
                    (c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABELS[c]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label htmlFor="expense-paid-by" className="mb-1 block font-mono text-[10px] uppercase text-muted">
                  Paid By
                </label>
                <select id="expense-paid-by"
                  value={paidById}
                  onChange={(e) => setPaidById(e.target.value)}
                  className="w-full rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-sm text-olive outline-none focus:border-olive"
                >
                  {trip.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="expense-date" className="mb-1 block font-mono text-[10px] uppercase text-muted">
                  Date &amp; Time
                </label>
                <div className="flex gap-2">
                  <input id="expense-date"
                    type="datetime-local"
                    value={occurredAt}
                    onChange={(e) => {
                      const date = e.target.value;
                      setOccurredAt(date);
                      if (!canOverride && date !== localDateTime(draftDate)) setOverrideIds([]);
                    }}
                    className="w-full min-w-0 rounded-sm border border-hairline bg-parchment/40 px-2.5 py-2 font-mono text-xs text-olive outline-none focus:border-olive"
                  />

                </div>
              </div>
            </div>

            {/* Split Type & Fixed Cost Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-y border-dashed border-hairline py-3">
              <div role="group" aria-label="Split mode" className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] uppercase text-muted">
                  Split Mode:
                </span>
                <button
                  type="button"
                  aria-pressed={splitType === 'equal'}
                  onClick={() => changeSplitType('equal')}
                  className={`rounded-sm border px-3 py-1 text-xs font-medium ${
                    splitType === 'equal'
                      ? 'border-olive bg-olive text-paper'
                      : 'border-hairline bg-parchment/50 text-olive'
                  }`}
                >
                  Equal Split
                </button>
                <button
                  type="button"
                  aria-pressed={splitType === 'exact'}
                  onClick={() => changeSplitType('exact')}
                  className={`rounded-sm border px-3 py-1 text-xs font-medium ${
                    splitType === 'exact'
                      ? 'border-olive bg-olive text-paper'
                      : 'border-hairline bg-parchment/50 text-olive'
                  }`}
                >
                  Exact Amounts
                </button>
                <Button type="button" aria-pressed={splitType === 'percentage'} variant={splitType === 'percentage' ? 'primary' : 'outline'} onClick={() => changeSplitType('percentage')}>
                  Percentage
                </Button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-olive cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFixedCost}
                  onChange={(e) => setIsFixedCost(e.target.checked)}
                  className="accent-olive"
                />
                <Lock className="h-3.5 w-3.5 text-terracotta" />
                Fixed / Upfront Cost (pre-booked)
              </label>
            </div>

            {/* Participant & Eligibility List */}
            <fieldset className="min-w-0">
              <legend className="mb-2 font-mono text-[10px] uppercase tracking-wider text-muted">
                Participants
              </legend>
              <div className="mb-2 flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setSelectedIds(trip.members.filter((member) => isSelectedAndEligible(member.id)).map((member) => member.id))}>Select All</Button>
                <Button type="button" variant="ghost" onClick={() => setSelectedIds([])}>Deselect All</Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {trip.members.map((m) => {
                  const eligible = isMemberEligibleByDate(m, expenseDate);
                  const checked = selectedIds.includes(m.id);
                  const overridden = overrideIds.includes(m.id);
                  return (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-hairline bg-parchment/40 px-3 py-2 text-xs"
                    >
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked && isSelectedAndEligible(m.id)}
                          disabled={!eligible && !overridden && !isSelectedAndEligible(m.id)}
                          onChange={() => toggleParticipant(m.id)}
                          className="accent-olive"
                        />
                        <span className="font-medium text-olive">{m.name}</span>
                        {!eligible && (
                          <span className="font-mono text-[10px] text-terracotta-ink">
                            (Outside join/leave window)
                          </span>
                        )}
                      </label>

                      {!eligible && canOverride && (
                        <button
                          type="button"
                          aria-pressed={overridden}
                          aria-label={"Override participation for " + m.name}
                          onClick={() => {
                            toggleOverride(m.id);
                            if (!checked) toggleParticipant(m.id);
                          }}
                          className={`rounded-sm border px-2 py-0.5 font-mono text-[10px] ${
                            overridden
                              ? 'border-terracotta-ink bg-terracotta-ink text-paper'
                              : 'border-hairline bg-paper text-muted'
                          }`}
                        >
                          {overridden ? 'Admin Override ON' : 'Override Include'}
                        </button>
                      )}

                      {splitType !== 'equal' && checked && isSelectedAndEligible(m.id) && (
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          aria-label={m.name + (splitType === "percentage" ? " percentage" : " exact share")}
                          placeholder={splitType === "percentage" ? "0.00%" : "0.00"}
                          value={exactMajorInputs[m.id] ?? ''}
                          onChange={(e) =>
                            setExactMajorInputs((prev) => ({
                              ...prev,
                              [m.id]: e.target.value,
                            }))
                          }
                          className="w-24 rounded-sm border border-hairline bg-paper px-2 py-1 font-mono text-xs text-olive outline-none focus:border-olive"
                        />
                      )}
                      {checked && preview?.[m.id] !== undefined && (
                        <span className="font-mono text-xs text-olive">{formatMinorCurrency(preview[m.id], trip.baseCurrency)}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>

            {formError && (
              <div role="alert" className="flex items-center gap-2 rounded-sm border border-terracotta/50 bg-terracotta/10 px-3 py-2 text-xs text-terracotta-ink">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={closeForm}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={busy || !canEdit}>
                {busy ? 'Saving?' : 'Save to Ledger'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {!deleting && deleteError && <p role="alert" className="text-sm text-terracotta-ink">{deleteError}</p>}
      {deleting && <ConfirmDialog title="Delete receipt" description={deleting.title} busy={busy}
        onDismiss={() => { setDeleting(null); setDeleteError(""); }}>
        {deleteError && <p role="alert" className="mt-2 text-sm text-terracotta-ink">{deleteError}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => { setDeleting(null); setDeleteError(""); }}>Cancel</Button>
          <Button variant="terracotta" disabled={busy} onClick={() => void handleDelete(deleting)}>Confirm Delete</Button>
        </div>
      </ConfirmDialog>}
      {/* Date-Grouped Expense Ledger */}
      {groupedByDate.length === 0 ? (
        <Card className="p-10 text-center">
          <Receipt className="mx-auto h-7 w-7 text-muted" />
          <h2 className="mt-3 font-display text-lg font-semibold text-olive">
            No expenses in this category
          </h2>
          <p className="mt-1 text-sm text-muted">
            Switch category filters or add a new receipt above.
          </p>
        </Card>
      ) : (
        <div className="space-y-8">
          {groupedByDate.map(([dateKey, dayExpenses]) => (
            <section key={dateKey} className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-olive">
                  {new Date(dateKey + 'T12:00').toLocaleDateString('en-IN', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                <div className="h-px flex-1 bg-hairline" />
                <span className="font-mono text-xs text-muted">
                  {dayExpenses.length} receipt{dayExpenses.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="space-y-3">
                {dayExpenses.map((exp) => {
                  const payer = memberMap.get(exp.paidByMemberId);
                  const { includedIds, excludedByWindowIds } =
                    resolveExpenseParticipants(exp, trip.members);
                  const shares = computeExpenseSharesMinor(exp, trip.members);

                  return (
                    <Card key={exp.id} className="overflow-hidden">
                      <div className="p-5">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Receipt className="h-4 w-4 text-terracotta" />
                              <h3 className="font-display text-lg font-semibold text-olive">
                                {exp.title}
                              </h3>
                              <Badge variant="neutral">
                                {CATEGORY_LABELS[exp.category]}
                              </Badge>
                              <Badge
                                variant={
                                  exp.splitType === 'exact' ? 'olive' : 'sage'
                                }
                              >
                                {exp.splitType === 'exact'
                                  ? 'Exact Split'
                                  : exp.splitType === 'percentage' ? 'Percentage Split' : 'Equal Split'}
                              </Badge>
                              {exp.isFixedCost && (
                                <Badge variant="terracotta">
                                  <Lock className="h-3 w-3" />
                                  Fixed Cost
                                </Badge>
                              )}
                            </div>

                            <div className="font-mono text-xs text-muted">
                              Day {exp.dayNumber} · Paid by{' '}
                              <span className="font-semibold text-olive">
                                {payer?.name ?? 'Unknown'}
                              </span>
                            </div>

                            {exp.notes && (
                              <p className="text-xs text-muted">{exp.notes}</p>
                            )}
                          </div>

                          <div className="text-right">
                            <div className="font-mono text-xl font-semibold tabular-nums text-olive">
                              {formatMinorCurrency(
                                exp.amountMinor,
                                trip.baseCurrency
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-muted">
                              {includedIds.length} participant
                              {includedIds.length === 1 ? '' : 's'}
                            </div>
                          </div>
                        </div>
                      </div>

                      {canEdit && canEditExisting && (
                        <div className="flex flex-wrap justify-end gap-2 px-5 pb-3">
                              <Button variant="ghost" disabled={busy} onClick={() => openForm(exp)}>
                                <Pencil className="h-3.5 w-3.5" /> Edit
                              </Button>
                              <Button variant="ghost" disabled={busy} aria-label={"Delete " + exp.title} onClick={() => { setDeleteError(""); setDeleting(exp); }}>
                                <Trash2 className="h-3.5 w-3.5" /> Delete
                              </Button>

                        </div>
                      )}
                      {/* Receipt Share Strip */}
                      <div className="border-t border-dashed border-hairline bg-parchment/60 px-5 py-3 flex flex-wrap items-center gap-2">
                        {includedIds.map((memberId) => {
                          const m = memberMap.get(memberId);
                          if (!m) return null;
                          const isOverride =
                            exp.adminOverrideIds?.includes(memberId);
                          return (
                            <span
                              key={memberId}
                              className="inline-flex items-center gap-1.5 rounded-sm border border-hairline bg-paper px-2.5 py-1 text-xs"
                            >
                              <span className="text-olive">
                                {m.name.split(' ')[0]}
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-olive">
                                {formatMinorCurrency(
                                  shares[memberId] ?? 0,
                                  trip.baseCurrency
                                )}
                              </span>
                              {isOverride && (
                                <span className="font-mono text-[9px] uppercase text-terracotta-ink">
                                  override
                                </span>
                              )}
                            </span>
                          );
                        })}

                        {excludedByWindowIds.map((memberId) => {
                          const m = memberMap.get(memberId);
                          if (!m) return null;
                          return (
                            <span
                              key={memberId}
                              className="inline-flex items-center gap-1 rounded-sm border border-terracotta/40 bg-terracotta/10 px-2 py-1 font-mono text-[11px] text-terracotta-ink"
                            >
                              <AlertCircle className="h-3 w-3" />
                              {m.name.split(' ')[0]} excluded (outside dates)
                            </span>
                          );
                        })}
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

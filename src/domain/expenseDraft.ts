import { localDateTime, tripDay } from './dates.ts';
import { isMemberEligibleByDate } from './eligibility.ts';
import { minorToDecimal, parseMinorCurrency } from './money.ts';
import { allocateEqualShares, allocateExactShares, allocatePercentages } from './splitting.ts';
import type { Expense, ExpenseCategory, SplitType, TripMember } from '../types/trip';

export interface ExpenseDraft {
  id: string;
  original?: Expense;
  initialInstant: string;
  title: string;
  amount: string;
  category: ExpenseCategory;
  localDate: string;
  payerId: string;
  splitType: SplitType;
  isFixedCost: boolean;
  selectedIds: string[];
  overrideIds: string[];
  shareInputs: Record<string, string>;
}

export function createExpenseDraft(members: TripMember[], id: string, now: string, original?: Expense): ExpenseDraft {
  const date = original?.occurredAt ?? now;
  return {
    id: original?.id ?? id,
    original,
    initialInstant: date,
    title: original?.title ?? '',
    amount: original ? minorToDecimal(original.amountMinor) : '',
    category: original?.category ?? 'food',
    localDate: localDateTime(date),
    payerId: original?.paidByMemberId ?? members.find(({ status }) => status === 'active')?.id ?? '',
    splitType: original?.splitType ?? 'equal',
    isFixedCost: original?.isFixedCost ?? false,
    selectedIds: original?.participantIds ?? members.filter((member) => isMemberEligibleByDate(member, date)).map(({ id }) => id),
    overrideIds: original?.adminOverrideIds ?? [],
    shareInputs: Object.fromEntries(
      Object.entries(original?.percentageBasisPoints ?? original?.exactSharesMinor ?? {}).map(([id, value]) => [id, minorToDecimal(value)])
    ),
  };
}

type Validation =
  | { ok: true; expense: Expense; shares: Record<string, number> }
  | { ok: false; message: string };

export function analyzeExpenseDraft(draft: ExpenseDraft, members: TripMember[], tripStart: string, canOverride: boolean) {
  const { original, localDate } = draft;
  // Keep the exact instant (including seconds and offset) when the visible
  // datetime input has not changed. An edit can preserve historical shares.
  const dateChanged = localDateTime(draft.initialInstant) !== localDate;
  const unchanged = dateChanged ? undefined : original;
  const occurredAt = dateChanged ? localDate : draft.initialInstant;
  const historic = new Set(unchanged?.savedSharesMinor ? unchanged.participantIds : []);
  const selected = new Set(draft.selectedIds);
  const overrides = new Set(draft.overrideIds);
  const historicOverrides = new Set(unchanged?.adminOverrideIds ?? []);
  const participantRows = members.map((member) => {
    const inWindow = isMemberEligibleByDate(member, occurredAt);
    const overridden = overrides.has(member.id) && (canOverride || historicOverrides.has(member.id));
    const eligible = inWindow || overridden || historic.has(member.id);
    return { member, inWindow, overridden, eligible, selected: eligible && selected.has(member.id) };
  });
  // Allocation itself orders equal-share remainders by member ID.
  const participants = participantRows.filter((row) => row.selected);
  const ids = participants.map(({ member }) => member.id);
  const entries: [string, number][] = [];
  if (draft.splitType !== 'equal') {
    for (const id of ids) {
      const amount = parseMinorCurrency(draft.shareInputs[id] ?? '');
      if (amount !== null) entries.push([id, amount]);
    }
  }
  const shares = Object.fromEntries(entries);
  const total = parseMinorCurrency(draft.amount);
  const preview = splitPreview(draft.splitType, total, ids, shares);
  const validation = validate();
  return { participantRows, preview, validation };

  function validate(): Validation {
    const title = draft.title.trim();
    if (!title || !total || !members.some(({ id }) => id === draft.payerId) || !localDateTime(occurredAt)) {
      return { ok: false, message: 'Enter a title, positive amount, payer, and valid date.' };
    }
    if (!ids.length) return { ok: false, message: 'Select at least one eligible participant.' };
    const exact = draft.splitType === 'exact' ? allocateExactShares(total, ids, shares) : undefined;
    if (exact === null) return { ok: false, message: 'Exact shares must add up to the expense amount.' };
    if (!preview) {
      return { ok: false, message: 'Enter a percentage for each participant that adds up to 100%.' };
    }
    return {
      ok: true,
      shares: exact ?? preview,
      expense: {
        id: draft.id,
        version: original?.version,
        title,
        amountMinor: total,
        category: draft.category,
        occurredAt: new Date(occurredAt).toISOString(),
        occurredOn: unchanged ? unchanged.occurredOn : localDate.slice(0, 10),
        dayNumber: unchanged?.dayNumber ?? tripDay(tripStart, occurredAt),
        paidByMemberId: draft.payerId,
        splitType: draft.splitType,
        isFixedCost: draft.isFixedCost,
        participantIds: ids,
        exactSharesMinor: exact,
        percentageBasisPoints: draft.splitType === 'percentage' ? shares : undefined,
        adminOverrideIds: participants.filter(({ overridden }) => overridden).map(({ member }) => member.id),
        notes: original?.notes,
      },
    };
  }
}

function splitPreview(type: SplitType, total: number | null, ids: string[], shares: Record<string, number>) {
  if (total === null) return null;
  switch (type) {
    case 'equal': return allocateEqualShares(total, ids);
    case 'exact': return shares;
    case 'percentage': return allocatePercentages(total, ids, shares);
  }
}

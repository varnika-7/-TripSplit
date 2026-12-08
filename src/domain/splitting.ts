import type { Expense, TripMember } from '../types/trip';
import { resolveExpenseParticipants } from './eligibility';

/**
 * Deterministically computes each participant's share in integer minor currency units.
 * Guarantees sum(shares) === expense.amountMinor.
 */
export function computeExpenseSharesMinor(
  expense: Expense,
  members: TripMember[]
): Record<string, number> {
  if (expense.savedSharesMinor) return expense.savedSharesMinor;
  const { includedIds } = resolveExpenseParticipants(expense, members);

  if (expense.splitType === 'exact' && expense.exactSharesMinor) {
    const result: Record<string, number> = {};
    for (const id of includedIds) {
      result[id] = expense.exactSharesMinor[id] ?? 0;
    }
    return result;
  }

  if (includedIds.length === 0) {
    return {};
  }

  if (expense.splitType === 'percentage') {
    return allocatePercentages(expense.amountMinor, includedIds, expense.percentageBasisPoints ?? {}) ?? {};
  }

  // Sort deterministically so remainder allocation never depends on UI array order
  const sortedIds = [...includedIds].sort();
  const count = sortedIds.length;
  const baseShare = Math.floor(expense.amountMinor / count);
  const remainder = expense.amountMinor % count;

  const shares: Record<string, number> = {};
  sortedIds.forEach((id, index) => {
    shares[id] = baseShare + (index < remainder ? 1 : 0);
  });

  return shares;
}

export function allocatePercentages(amount: number, ids: string[], points: Record<string, number>) {
  if (!Number.isSafeInteger(amount) || amount < 0 || !ids.length ||
      ids.some((id) => !Number.isInteger(points[id]) || points[id] < 0 || points[id] > 10_000) ||
      ids.reduce((sum, id) => sum + points[id], 0) !== 10_000) return null;
  const ranked = ids.map((id) => {
    const product = BigInt(amount) * BigInt(points[id]);
    return { id, share: Number(product / 10_000n), remainder: Number(product % 10_000n) };
  }).sort((a, b) => b.remainder - a.remainder || (a.id < b.id ? -1 : 1));
  const remaining = amount - ranked.reduce((sum, entry) => sum + entry.share, 0);
  return Object.fromEntries(ranked.map(({id, share}, index) => [id, share + Number(index < remaining)]));
}

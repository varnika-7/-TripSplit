import type { Expense, TripMember } from '../types/trip';
import { resolveExpenseParticipants } from './eligibility.ts';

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

  if (expense.splitType === 'exact') {
    return allocateExactShares(expense.amountMinor, includedIds, expense.exactSharesMinor ?? {}) ?? {};
  }
  if (expense.splitType === 'percentage') {
    return allocatePercentages(expense.amountMinor, includedIds, expense.percentageBasisPoints ?? {}) ?? {};
  }

  return allocateEqualShares(expense.amountMinor, includedIds);
}

export function allocateExactShares(amount: number, ids: string[], shares: Record<string, number>) {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length || !Number.isSafeInteger(amount) || amount < 0) return null;
  let remaining = amount;
  for (const id of uniqueIds) {
    const share = shares[id];
    if (!Number.isSafeInteger(share) || share < 0 || share > remaining) return null;
    remaining -= share;
  }
  return remaining === 0 ? Object.fromEntries(uniqueIds.map((id) => [id, shares[id]])) : null;
}

export function allocateEqualShares(amount: number, ids: string[]): Record<string, number> {
  const sortedIds = [...new Set(ids)].sort();
  const count = sortedIds.length;
  if (!count || !Number.isSafeInteger(amount) || amount < 0) return {};
  const baseShare = Math.floor(amount / count);
  const remainder = amount % count;
  return Object.fromEntries(sortedIds.map((id, index) => [id, baseShare + Number(index < remainder)]));
}

export function allocatePercentages(amount: number, ids: string[], points: Record<string, number>) {
  if (!Number.isSafeInteger(amount) || amount < 0 || !ids.length || new Set(ids).size !== ids.length ||
      ids.some((id) => !Number.isInteger(points[id]) || points[id] < 0 || points[id] > 10_000) ||
      ids.reduce((sum, id) => sum + points[id], 0) !== 10_000) return null;
  const ranked = ids.map((id) => {
    const product = BigInt(amount) * BigInt(points[id]);
    return { id, share: Number(product / 10_000n), remainder: Number(product % 10_000n) };
  }).sort((a, b) => b.remainder - a.remainder || (a.id < b.id ? -1 : 1));
  const remaining = amount - ranked.reduce((sum, entry) => sum + entry.share, 0);
  return Object.fromEntries(ranked.map(({id, share}, index) => [id, share + Number(index < remaining)]));
}

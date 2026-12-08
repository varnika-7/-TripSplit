import type { Expense, TripMember } from '../types/trip';
import { resolveExpenseParticipants } from './eligibility.ts';

const FULL_PERCENTAGE = 10_000;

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
  const entries: [string, number][] = [];
  for (const id of uniqueIds) {
    const share = shares[id];
    if (share === undefined || !Number.isSafeInteger(share) || share < 0 || share > remaining) return null;
    remaining -= share;
    entries.push([id, share]);
  }
  return remaining === 0 ? Object.fromEntries(entries) : null;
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
  if (!Number.isSafeInteger(amount) || amount < 0 || !ids.length || new Set(ids).size !== ids.length) return null;
  let totalPoints = 0;
  let remaining = amount;
  const divisor = BigInt(FULL_PERCENTAGE);
  const ranked: { id: string; share: number; remainder: number }[] = [];
  for (const id of ids) {
    const weight = points[id];
    if (weight === undefined || !Number.isInteger(weight) || weight < 0 || weight > FULL_PERCENTAGE) return null;
    totalPoints += weight;
    if (totalPoints > FULL_PERCENTAGE) return null;
    const product = BigInt(amount) * BigInt(weight);
    const share = Number(product / divisor);
    remaining -= share;
    ranked.push({ id, share, remainder: Number(product % divisor) });
  }
  if (totalPoints !== FULL_PERCENTAGE) return null;
  ranked.sort((a, b) => b.remainder - a.remainder || (a.id < b.id ? -1 : 1));
  return Object.fromEntries(ranked.map(({id, share}, index) => [id, share + Number(index < remaining)]));
}

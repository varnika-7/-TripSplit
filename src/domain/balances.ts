import type { Expense, MemberBalance, TripMember, SettlementPayment } from '../types/trip';
import { computeExpenseSharesMinor } from './splitting.ts';

/**
 * Computes running paid, consumed, and net balances for every trip member
 * using integer minor currency units.
 */
export function computeMemberBalances(
  members: TripMember[],
  expenses: Expense[],
  settlements: SettlementPayment[] = []
): MemberBalance[] {
  const paidMap = new Map<string, number>();
  const consumedMap = new Map<string, number>();

  for (const m of members) {
    paidMap.set(m.id, 0);
    consumedMap.set(m.id, 0);
  }

  for (const expense of expenses) {
    paidMap.set(
      expense.paidByMemberId,
      (paidMap.get(expense.paidByMemberId) ?? 0) + expense.amountMinor
    );

    const shares = computeExpenseSharesMinor(expense, members);
    for (const [memberId, shareMinor] of Object.entries(shares)) {
      consumedMap.set(memberId, (consumedMap.get(memberId) ?? 0) + shareMinor);
    }
  }

  const adjustments = new Map<string, number>();
  for (const payment of settlements) {
    adjustments.set(payment.fromMemberId, (adjustments.get(payment.fromMemberId) ?? 0) + payment.amountMinor);
    adjustments.set(payment.toMemberId, (adjustments.get(payment.toMemberId) ?? 0) - payment.amountMinor);
  }
  return members.map((m) => {
    const paidMinor = paidMap.get(m.id) ?? 0;
    const consumedMinor = consumedMap.get(m.id) ?? 0;
    return {
      memberId: m.id,
      paidMinor,
      consumedMinor,
      netMinor: paidMinor - consumedMinor + (adjustments.get(m.id) ?? 0),
    };
  });
}

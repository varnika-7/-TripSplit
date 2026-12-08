import type { MemberBalance, SettlementTransfer } from '../types/trip';

/**
 * Matches the largest outstanding debtor and creditor first. Transfers
 * eliminate circular debts and clear at least one balance per iteration.
 */
export function computeSimplifiedSettlement(
  balances: MemberBalance[]
): SettlementTransfer[] {
  const creditors = balances
    .filter((b) => b.netMinor > 0)
    .map((b) => ({ memberId: b.memberId, amount: b.netMinor }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const debtors = balances
    .filter((b) => b.netMinor < 0)
    .map((b) => ({ memberId: b.memberId, amount: Math.abs(b.netMinor) }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  let debtor = debtors[i];
  let creditor = creditors[j];
  while (debtor && creditor) {
    const transferAmount = Math.min(debtor.amount, creditor.amount);

    transfers.push({
      fromMemberId: debtor.memberId,
      toMemberId: creditor.memberId,
      amountMinor: transferAmount,
    });

    debtor.amount -= transferAmount;
    creditor.amount -= transferAmount;

    if (debtor.amount === 0) debtor = debtors[++i];
    if (creditor.amount === 0) creditor = creditors[++j];
  }

  return transfers;
}

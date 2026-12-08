import { computeExpenseSharesMinor } from './splitting.ts';
import type { Expense, ExpenseCategory, TripMember } from '../types/trip';

export function summarizeSpending(expenses: Expense[], members: TripMember[], memberId?: string) {
  const categories = new Map<ExpenseCategory, number>();
  const days = new Map<number, number>();
  let total = 0;
  let biggest: Expense | undefined;
  for (const expense of expenses) {
    const amount = memberId === undefined
      ? expense.amountMinor
      : computeExpenseSharesMinor(expense, members)[memberId] ?? 0;
    if (!amount) continue;
    categories.set(expense.category, (categories.get(expense.category) ?? 0) + amount);
    days.set(expense.dayNumber, (days.get(expense.dayNumber) ?? 0) + amount);
    total += amount;
    if (!biggest || expense.amountMinor > biggest.amountMinor) biggest = expense;
  }
  return { total, biggest, categories: [...categories], days: [...days].sort(([a], [b]) => a - b) };
}

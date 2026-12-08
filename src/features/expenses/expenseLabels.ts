import type { ExpenseCategory, SplitType } from '../../types/trip';

export const EXPENSE_CATEGORIES: { id: ExpenseCategory; label: string }[] = [
  { id: 'stay', label: 'Stay' },
  { id: 'food', label: 'Food' },
  { id: 'transport', label: 'Transport' },
  { id: 'activities', label: 'Activities' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'other', label: 'Other' },
];

export const SPLIT_MODES: { id: SplitType; label: string; badge: string }[] = [
  { id: 'equal', label: 'Equal Split', badge: 'Equal Split' },
  { id: 'exact', label: 'Exact Amounts', badge: 'Exact Split' },
  { id: 'percentage', label: 'Percentage', badge: 'Percentage Split' },
];

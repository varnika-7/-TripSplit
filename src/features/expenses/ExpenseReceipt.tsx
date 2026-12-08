import { AlertCircle, Lock, Pencil, Receipt, Trash2 } from 'lucide-react';
import { Badge, Button, Card } from '../../components/ui/Primitives';
import { resolveExpenseParticipants } from '../../domain/eligibility';
import { formatMinorCurrency } from '../../domain/money';
import { computeExpenseSharesMinor } from '../../domain/splitting';
import type { CurrencyCode, Expense, TripMember } from '../../types/trip';
import { EXPENSE_CATEGORIES, SPLIT_MODES } from './expenseLabels';

export function ExpenseReceipt({ expense, members, memberMap, currency, busy, onEdit, onDelete }: {
  expense: Expense;
  members: TripMember[];
  memberMap: ReadonlyMap<string, TripMember>;
  currency: CurrencyCode;
  busy: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { includedIds, excludedByWindowIds } = resolveExpenseParticipants(expense, members);
  const shares = computeExpenseSharesMinor(expense, members);
  const payer = memberMap.get(expense.paidByMemberId);
  const category = EXPENSE_CATEGORIES.find(({ id }) => id === expense.category)?.label;
  const split = SPLIT_MODES.find(({ id }) => id === expense.splitType)?.badge;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Receipt className="h-4 w-4 text-terracotta" />
            <h3 className="break-words font-display text-lg font-semibold text-olive">{expense.title}</h3>
            <Badge variant="neutral">{category}</Badge>
            <Badge variant={expense.splitType === 'exact' ? 'olive' : 'sage'}>{split}</Badge>
            {expense.isFixedCost && <Badge variant="terracotta"><Lock className="h-3 w-3" /> Fixed Cost</Badge>}
          </div>
          <div className="font-mono text-xs text-muted">
            Day {expense.dayNumber} · Paid by <span className="font-semibold text-olive">{payer?.name ?? 'Unknown'}</span>
          </div>
          {expense.notes && <p className="break-words text-xs text-muted">{expense.notes}</p>}
        </div>
        <div className="text-right">
          <p className="font-mono text-xl font-semibold tabular-nums text-olive">{formatMinorCurrency(expense.amountMinor, currency)}</p>
          <p className="font-mono text-[11px] text-muted">{includedIds.length} {includedIds.length === 1 ? 'participant' : 'participants'}</p>
        </div>
      </div>
      {onEdit && onDelete && (
        <div className="flex flex-wrap justify-end gap-2 px-5 pb-3">
          <Button variant="ghost" disabled={busy} aria-label={'Edit ' + expense.title} onClick={onEdit}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
          <Button variant="ghost" disabled={busy} aria-label={'Delete ' + expense.title} onClick={onDelete}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
        </div>
      )}
      <ul aria-label="Receipt shares" className="flex flex-wrap items-center gap-2 border-t border-dashed border-hairline bg-parchment/60 px-5 py-3">
        {includedIds.map((id) => {
          const member = memberMap.get(id);
          if (!member) return null;
          return (
            <li key={id} className="inline-flex items-center gap-1.5 rounded-sm border border-hairline bg-paper px-2.5 py-1 text-xs">
              <span className="text-olive">{member.name.split(' ')[0]}</span>
              <span className="font-mono font-semibold tabular-nums text-olive">{formatMinorCurrency(shares[id] ?? 0, currency)}</span>
              {expense.adminOverrideIds?.includes(id) && <span className="font-mono text-[9px] uppercase text-terracotta-ink">override</span>}
            </li>
          );
        })}
        {excludedByWindowIds.map((id) => {
          const member = memberMap.get(id);
          if (!member) return null;
          return (
            <li key={id} className="inline-flex items-center gap-1 rounded-sm border border-terracotta/40 bg-terracotta/10 px-2 py-1 font-mono text-[11px] text-terracotta-ink">
              <AlertCircle className="h-3 w-3" /> {member.name.split(' ')[0]} excluded (outside dates)
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

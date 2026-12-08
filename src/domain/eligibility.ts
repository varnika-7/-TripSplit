import type { Expense, TripMember } from '../types/trip';

/**
 * Determines whether a member is eligible by default for an expense at `occurredAt`
 * based on their join and leave timestamps.
 */
export function isMemberEligibleByDate(member: TripMember, occurredAt: string): boolean {
  const expTime = Date.parse(occurredAt);
  const joinTime = Date.parse(member.joinedAt);
  if (!Number.isFinite(expTime) || !Number.isFinite(joinTime) || expTime < joinTime) {
    return false;
  }
  if (member.leftAt) {
    const leaveTime = Date.parse(member.leftAt);
    if (expTime > leaveTime) {
      return false;
    }
  }
  return !member.inactiveWindows?.some(({ leftAt, returnedAt }) =>
    expTime > Date.parse(leftAt) && expTime < Date.parse(returnedAt)
  );
}

/**
 * Resolves the effective participants for an expense, honoring:
 * 1) Explicit participant list
 * 2) Temporal join/leave eligibility
 * 3) Admin explicit overrides for out-of-window members
 */
export function resolveExpenseParticipants(
  expense: Expense,
  members: TripMember[]
): { includedIds: string[]; excludedByWindowIds: string[] } {
  if (expense.savedSharesMinor) {
    return { includedIds: expense.participantIds, excludedByWindowIds: [] };
  }
  const memberById = new Map(members.map((m) => [m.id, m]));
  const overrides = new Set(expense.adminOverrideIds ?? []);
  const includedIds: string[] = [];
  const excludedByWindowIds: string[] = [];

  for (const memberId of new Set(expense.participantIds)) {
    const member = memberById.get(memberId);
    if (!member) continue;
    if (isMemberEligibleByDate(member, expense.occurredAt) || overrides.has(memberId)) {
      includedIds.push(memberId);
    } else {
      excludedByWindowIds.push(memberId);
    }
  }

  return { includedIds, excludedByWindowIds };
}

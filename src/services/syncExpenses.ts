import type { PendingExpense } from './offlineStore';
import { errorMessage, isConnectionError } from '../lib/errors.ts';

export async function syncPendingExpenses(
  userId: string,
  drafts: PendingExpense[],
  options: {
    isCurrent: () => boolean;
    sessionUserId: () => Promise<string | undefined>;
    upload: (draft: PendingExpense) => Promise<void>;
    save: (draft: PendingExpense) => Promise<unknown>;
    remove: (id: string) => Promise<unknown>;
    onUploaded: () => void;
  },
) {
  for (const draft of drafts) {
    if (!options.isCurrent()) break;
    if (draft.userId !== userId || draft.error) continue;
    const sessionUserId = await options.sessionUserId();
    if (!options.isCurrent()) break;
    if (sessionUserId !== userId) return 'auth';
    try {
      await options.upload(draft);
    } catch (error) {
      if (!options.isCurrent()) break;
      if (isConnectionError(error)) return 'connection';
      await options.save({ ...draft, error: errorMessage(error) });
      continue;
    }
    await options.remove(draft.id);
    options.onUploaded();
  }
  return 'finished';
}

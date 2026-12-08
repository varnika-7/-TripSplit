import { useCallback, useEffect, useRef, useState } from 'react';
import { listPending, removePending, savePending, type PendingExpense } from './offlineStore';
import { saveTripExpense } from './tripService';
import { getInitialSession } from './authService';

export function useOfflineExpenses(userId: string | undefined, refresh: () => Promise<void>) {
  const [online, setOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState<PendingExpense[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const activeUser = useRef(userId);
  activeUser.current = userId;
  const running = useRef(false);
  const dirty = useRef(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const drafts = await listPending(userId);
      if (activeUser.current === userId) setPending(drafts);
    } catch {
      if (activeUser.current === userId) setError('Could not read pending receipts from this device.');
    }
  }, [userId]);

  const sync = useCallback(async () => {
    if (!userId || !navigator.onLine || activeUser.current !== userId) return;
    if (running.current) { dirty.current = true; return; }
    running.current = true;
    setSyncing(true);
    setError('');
    const upload = async () => {
      let changed = false;
      try {
        for (const draft of await listPending(userId)) {
          if (!navigator.onLine || activeUser.current !== userId) break;
          if (draft.error) continue;
          const session = await getInitialSession();
          if (activeUser.current !== userId) break;
          if (session?.user.id !== userId) {
            setError('Sign in again to sync your saved receipts.');
            break;
          }
          try {
            await saveTripExpense(draft.tripId, draft.expense, userId);
          } catch (err) {
            if (!navigator.onLine) break;
            const message = (err as Error).message;
            if (/fetch|network|timeout|connection|gateway|temporar/i.test(message)) {
              setError('Could not reach the ledger. Your pending receipts are saved.');
              break;
            }
            await savePending({ ...draft, error: message });
            continue;
          }
          await removePending(draft.id);
          changed = true;
        }
      } finally {
        if (changed && activeUser.current === userId) await refresh();
      }
    };
    try {
      do {
        dirty.current = false;
        if (navigator.locks) await navigator.locks.request('tripsplit-sync-' + userId, upload);
        else await upload();
      } while (dirty.current && activeUser.current === userId && navigator.onLine);
    } catch {
      if (activeUser.current === userId) setError('Sync paused. Pending receipts are still saved on this device.');
    } finally {
      running.current = false;
      setSyncing(false);
      await load();
    }
  }, [userId, refresh, load]);

  useEffect(() => {
    const update = () => { setOnline(navigator.onLine); if (navigator.onLine) void sync(); };
    void load();
    update();
    const timer = window.setInterval(() => { if (navigator.onLine) void sync(); }, 30_000);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      window.removeEventListener('focus', update);
    };
  }, [load, sync]);

  const enqueue = async (draft: PendingExpense) => {
    if (draft.userId !== activeUser.current) throw new Error('Sign in to save this receipt.');
    await savePending(draft);
    await load();
    void sync();
  };

  const retry = async (draft: PendingExpense) => enqueue({ ...draft, error: undefined });

  return { online, pending: pending.filter((draft) => draft.userId === userId), syncing, error, enqueue, retry, sync };
}

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { listPending, removePending, savePending, type PendingExpense } from './offlineStore';
import { saveTripExpense } from './tripService';
import { getInitialSession } from './authService';
import { syncPendingExpenses } from './syncExpenses';

const RETRY_INTERVAL_MS = 30_000;

export function useOfflineExpenses(userId: string | undefined, refresh: () => Promise<void>) {
  const [online, setOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState<PendingExpense[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const activeUser = useRef(userId);
  const running = useRef(false);
  const dirty = useRef(false);
  const latestSync = useRef<() => Promise<void>>();
  useLayoutEffect(() => {
    activeUser.current = userId;
    return () => { activeUser.current = undefined; };
  }, [userId]);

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
        const result = await syncPendingExpenses(userId, await listPending(userId), {
          isCurrent: () => navigator.onLine && activeUser.current === userId,
          sessionUserId: async () => (await getInitialSession())?.user.id,
          upload: (draft) => saveTripExpense(draft.tripId, draft.expense, userId),
          save: savePending,
          remove: removePending,
          onUploaded: () => { changed = true; },
        });
        if (activeUser.current === userId) {
          if (result === 'auth') setError('Sign in again to sync your saved receipts.');
          if (result === 'connection') setError('Could not reach the ledger. Your pending receipts are saved.');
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
      if (dirty.current && activeUser.current !== userId) void latestSync.current?.();
    }
  }, [userId, refresh, load]);
  useLayoutEffect(() => { latestSync.current = sync; }, [sync]);

  useEffect(() => {
    const update = () => { setOnline(navigator.onLine); if (navigator.onLine) void sync(); };
    void load();
    update();
    const timer = window.setInterval(() => { if (navigator.onLine) void sync(); }, RETRY_INTERVAL_MS);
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

  const enqueue = useCallback(async (draft: PendingExpense) => {
    if (draft.userId !== activeUser.current) throw new Error('Sign in to save this receipt.');
    await savePending(draft);
    await load();
    void sync();
  }, [load, sync]);

  const retry = useCallback((draft: PendingExpense) => enqueue({ ...draft, error: undefined }), [enqueue]);

  return { online, pending: pending.filter((draft) => draft.userId === userId), syncing, error, enqueue, retry, sync };
}

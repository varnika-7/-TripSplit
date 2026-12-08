import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage, isConnectionError } from '../../lib/errors';
import { cacheTrips, cachedTrips, forgetCachedTrip } from '../../services/offlineStore';
import { fetchMyTrips, subscribeToTrips } from '../../services/tripService';
import type { Trip } from '../../types/trip';

const EMPTY_TRIPS: Trip[] = [];

export function useTripArchive(userId: string | undefined) {
  const [snapshot, setSnapshot] = useState<{ userId: string; source: 'cloud' | 'cache'; trips: Trip[] }>();
  const [failure, setFailure] = useState<{ userId: string; message: string }>();
  const request = useRef(0);
  const invalidate = useCallback(() => { ++request.current; }, []);
  const refresh = useCallback(async () => {
    if (!userId) return;
    const sequence = ++request.current;
    try {
      if (!navigator.onLine) throw new Error('Offline');
      const trips = await fetchMyTrips(userId);
      if (sequence !== request.current) return;
      setSnapshot({ userId, source: 'cloud', trips });
      setFailure(undefined);
      void cacheTrips(userId, trips).catch(() => { /* Online data remains available. */ });
    } catch (error) {
      if (sequence !== request.current) return;
      if (!navigator.onLine || isConnectionError(error)) {
        const trips = await cachedTrips(userId).catch(() => []);
        if (sequence !== request.current) return;
        if (trips.length) {
          setSnapshot({ userId, source: 'cache', trips });
          setFailure(undefined);
          return;
        }
      }
      setFailure({ userId, message: errorMessage(error) });
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const reload = () => { void refresh(); };
    reload();
    const unsubscribe = subscribeToTrips(reload);
    window.addEventListener('focus', reload);
    window.addEventListener('online', reload);
    return () => {
      invalidate();
      unsubscribe();
      window.removeEventListener('focus', reload);
      window.removeEventListener('online', reload);
    };
  }, [invalidate, refresh, userId]);

  const removeTrip = (tripId: string) => {
    if (!userId) return;
    void forgetCachedTrip(userId, tripId).catch(() => { /* Optional offline cache. */ });
    setSnapshot((current) => current?.userId === userId
      ? { ...current, trips: current.trips.filter((trip) => trip.id !== tripId) } : current);
  };

  const clear = () => {
    invalidate();
    setSnapshot(undefined);
    setFailure(undefined);
  };

  const current = userId && snapshot?.userId === userId ? snapshot : undefined;
  const error = failure?.userId === userId ? failure?.message ?? '' : '';
  return { trips: current?.trips ?? EMPTY_TRIPS, fromCache: current?.source === 'cache', loading: !current && !error, error, refresh, removeTrip, clear };
}

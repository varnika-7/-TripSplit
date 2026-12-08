import type { Expense, Trip } from '../types/trip';

export interface PendingExpense {
  id: string;
  userId: string;
  tripId: string;
  tripName: string;
  expense: Expense;
  error?: string;
}

let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('tripsplit-offline', 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('trips');
      open.result.createObjectStore('expenses', { keyPath: 'id' }).createIndex('byUser', 'userId');
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  }).catch((error) => { database = undefined; throw error; });
  return database;
}

async function transact<T>(
  store: 'trips' | 'expenses', mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = operation(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error('Offline storage failed.'));
  });
}

export function cacheTrips(userId: string, trips: Trip[]) {
  const privateArchive = trips.map((trip) => ({
    ...trip, inviteCode: '', members: trip.members.map((member) => ({ ...member, email: '' })),
  }));
  return transact('trips', 'readwrite', (store) => store.put(privateArchive, userId));
}

export async function cachedTrips(userId: string): Promise<Trip[]> {
  return (await transact('trips', 'readonly', (store) => store.get(userId))) ?? [];
}

export function clearTripCache(userId: string) {
  return transact('trips', 'readwrite', (store) => store.delete(userId));
}

export function listPending(userId: string): Promise<PendingExpense[]> {
  return transact('expenses', 'readonly', (store) => store.index('byUser').getAll(userId));
}

export function savePending(draft: PendingExpense) {
  return transact('expenses', 'readwrite', (store) => store.put(draft));
}

export function removePending(id: string) {
  return transact('expenses', 'readwrite', (store) => store.delete(id));
}

export function forgetCachedTrip(userId: string, tripId: string) {
  return transact('trips', 'readwrite', (store) => {
    const request = store.get(userId);
    request.onsuccess = () => {
      const trips = request.result as Trip[] | undefined;
      if (trips) store.put(trips.filter((trip) => trip.id !== tripId), userId);
    };
    return request;
  });
}

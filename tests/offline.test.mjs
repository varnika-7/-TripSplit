import assert from 'node:assert/strict';
import { test } from 'node:test';
import 'fake-indexeddb/auto';
import { SAMPLE_TRIPS } from '../src/data/sampleTrip.ts';
import { cacheTrips, cachedTrips, clearTripCache, forgetCachedTrip, listPending, removePending, savePending } from '../src/services/offlineStore.ts';
import { syncPendingExpenses } from '../src/services/syncExpenses.ts';

const draft = (id, changes = {}) => ({ id, userId: 'traveller', tripId: 'trip', expense: { id }, ...changes });

function queue(drafts, upload) {
  const pending = new Map(drafts.map((item) => [item.id, item]));
  const attempted = [];
  const completed = [];
  const options = {
    isCurrent: () => true,
    sessionUserId: async () => 'traveller',
    async upload(item) {
      attempted.push(item.expense.id);
      await upload?.(item);
    },
    save: async (item) => pending.set(item.id, item),
    remove: async (id) => pending.delete(id),
    onUploaded: () => completed.push('uploaded'),
  };
  return { pending, attempted, completed, options, run: () => syncPendingExpenses('traveller', [...pending.values()], options) };
}

test('sync clears acknowledged receipts, quarantines rejected drafts and skips other accounts', async () => {
  const ledger = queue([draft('accepted'), draft('rejected'), draft('next'), draft('prior', { error: 'Archived' }), draft('other', { userId: 'other' })], async ({id}) => {
    if (id === 'rejected') throw new Error('Trip was closed');
  });
  assert.equal(await ledger.run(), 'finished');
  assert.deepEqual(ledger.attempted, ['accepted', 'rejected', 'next']);
  assert.deepEqual([...ledger.pending.keys()], ['rejected', 'prior', 'other']);
  assert.equal(ledger.pending.get('rejected').error, 'Trip was closed');
  assert.equal(ledger.completed.length, 2);
});

test('network interruption keeps receipts for retry with the original receipt identifiers', async () => {
  let fail = true;
  const ledger = queue([draft('first'), draft('second')], async () => {
    if (fail) throw new Error('Failed to fetch');
  });
  assert.equal(await ledger.run(), 'connection');
  assert.equal(ledger.pending.get('first').error, undefined);
  assert.equal(ledger.pending.size, 2);
  fail = false;
  assert.equal(await ledger.run(), 'finished');
  assert.equal(ledger.pending.size, 0);
  assert.deepEqual(ledger.attempted, ['first', 'first', 'second']);
});

test('sync stops for the wrong session or when the account changes during authorization', async () => {
  const ledger = queue([draft('first')]);
  ledger.options.sessionUserId = async () => 'other';
  assert.equal(await ledger.run(), 'auth');
  let current = true;
  ledger.options.isCurrent = () => current;
  ledger.options.sessionUserId = async () => { current = false; return 'traveller'; };
  await ledger.run();
  assert.equal(ledger.pending.size, 1);
  assert.deepEqual(ledger.attempted, []);
});

test('IndexedDB cache isolates accounts and persists a redacted snapshot until removed', async () => {
  const [first, second] = SAMPLE_TRIPS;
  await cacheTrips('cache-one', [first, second]);
  await cacheTrips('cache-two', [first]);
  const [cached] = await cachedTrips('cache-one');
  assert.equal(cached.inviteCode, '');
  assert.ok(cached.members.every(({ email }) => email === ''));
  assert.equal(cached.expenses.length, first.expenses.length);
  assert.ok(first.inviteCode);
  await forgetCachedTrip('cache-one', first.id);
  assert.deepEqual((await cachedTrips('cache-one')).map(({ id }) => id), [second.id]);
  assert.deepEqual((await cachedTrips('cache-two')).map(({ id }) => id), [first.id]);
  await clearTripCache('cache-one');
  assert.deepEqual(await cachedTrips('cache-one'), []);
  assert.deepEqual(await cachedTrips('yet-uncached'), []);
  await forgetCachedTrip('yet-uncached', first.id);
});

test('IndexedDB queue retains rejected drafts and reuses the receipt ID when retried', async () => {
  const entry = draft('persistent', { userId: 'indexed-traveller' });
  const other = draft('persistent-other', { userId: 'indexed-other' });
  await savePending(entry);
  await savePending(other);
  let uploadFailure = { message: 'Trip was closed' };
  const uploaded = [];
  const options = {
    isCurrent: () => true,
    sessionUserId: async () => entry.userId,
    upload: async ({ expense }) => {
      if (uploadFailure) throw uploadFailure;
      uploaded.push(expense.id);
    },
    save: savePending, remove: removePending, onUploaded: () => {},
  };
  const sync = async () => syncPendingExpenses(entry.userId, await listPending(entry.userId), options);
  await sync();
  assert.equal((await listPending(entry.userId))[0].error, 'Trip was closed');
  assert.deepEqual(await listPending(other.userId), [other]);
  uploadFailure = undefined;
  await sync();
  assert.deepEqual(uploaded, []);
  await savePending(entry);
  await sync();
  assert.deepEqual(uploaded, [entry.expense.id]);
  assert.deepEqual(await listPending(entry.userId), []);
});

test('disconnect during a failed upload leaves its draft eligible for an automatic retry', async () => {
  let connected = true;
  const ledger = queue([draft('interrupted')], async () => {
    connected = false;
    throw undefined;
  });
  ledger.options.isCurrent = () => connected;
  await ledger.run();
  assert.deepEqual([...ledger.pending.values()], [draft('interrupted')]);
  assert.deepEqual(ledger.completed, []);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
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

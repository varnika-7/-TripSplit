import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { mapTrip, tripArchiveQuery } from '../src/services/tripQuery.ts';

test('the Supabase archive request includes receipt shares and payment history in one ordered query', async () => {
  const requests = [];
  const client = createClient('https://tripsplit.example', 'public-test-key', {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: async (input) => {
      requests.push(new URL(input));
      return new Response('[]', { headers: { 'Content-Type': 'application/json' } });
    } },
  });
  const { data, error } = await tripArchiveQuery(client);
  assert.equal(error, null);
  assert.deepEqual(data, []);
  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.equal(request.pathname, '/rest/v1/trips');
  assert.equal(request.searchParams.get('order'), 'created_at.desc');
  assert.match(request.searchParams.get('select'), /expense_participants\(member_id,share_minor,percentage_basis_points,is_admin_override\)/);
  assert.match(request.searchParams.get('select'), /settlement_payments\(id,from_member_id,to_member_id,amount_minor,paid_at,recorded_by\)/);
});

test('trip mapping preserves the ledger and filters expired invites and malformed inactive periods', () => {
  const inactiveWindow = { leftAt: '2026-01-01T10:00:00Z', returnedAt: '2026-01-01T11:00:00Z' };
  const expense = { id: 'receipt', version: 1, title: 'Hotel', amount_minor: '101', category: 'stay', occurred_at: '2026-01-05T10:00:00Z',
    occurred_on: '2026-01-05', day_number: 5, paid_by_member_id: 'member', split_type: 'percentage', is_fixed_cost: true, notes: '',
    expense_participants: [{ member_id: 'member', share_minor: '101', percentage_basis_points: 10000, is_admin_override: true }] };
  const row = {
    id: 'trip', owner_id: 'user', version: 1, route_version: 2, ledger_revision: 3, name: 'Rajasthan', origin: 'Delhi',
    destination: 'Jaipur', description: '', archived_at: null, base_currency: 'INR', start_date: '2026-01-01', end_date: '2026-01-06', status: 'upcoming',
    trip_invitations: [
      { code: 'DISABLED', is_active: false, expires_at: null },
      { code: 'EXPIRED', is_active: true, expires_at: '2026-01-01T00:00:00Z' },
      { code: 'CURRENT', is_active: true, expires_at: null },
    ],
    trip_members: [{ id: 'member', user_id: 'user', role: 'admin', status: 'active', joined_at: '2026-01-01T00:00:00Z',
      left_at: null, profiles: null, inactive_windows: [inactiveWindow, { leftAt: 'broken', returnedAt: '2026-01-01' }, null, {}] }],
    trip_stops: [{ id: 'b', order_index: 1 }, { id: 'a', order_index: 0, arrival_at: '2026-01-01T06:00:00Z' }],
    transport_segments: [{ id: 'leg', from_stop_id: 'a', to_stop_id: 'b', mode: 'train', notes: '' }],
    expenses: [expense, { ...expense, id: 'exact', split_type: 'exact', notes: 'Reference' }],
    settlement_payments: [{ id: 'pay', from_member_id: 'member', to_member_id: 'other', amount_minor: '50', paid_at: expense.occurred_at, recorded_by: 'user' }],
  };
  const mapped = mapTrip(row, new Date('2026-01-03T00:00:00Z'));
  assert.equal(mapped.inviteCode, 'CURRENT');
  assert.equal(mapped.status, 'ongoing');
  assert.equal(mapped.members[0].name, 'Traveller');
  assert.deepEqual(mapped.members[0].inactiveWindows, [inactiveWindow]);
  assert.deepEqual(mapped.stops.map(({ id }) => id), ['a', 'b']);
  assert.equal(mapped.stops[0].arrivalAt, '2026-01-01T06:00:00Z');
  assert.equal(mapped.stops[1].arrivalAt, '2026-01-01T08:00');
  assert.deepEqual(mapped.expenses[0].percentageBasisPoints, { member: 10000 });
  assert.deepEqual(mapped.expenses[0].savedSharesMinor, { member: 101 });
  assert.deepEqual(mapped.expenses[0].adminOverrideIds, ['member']);
  assert.equal(mapped.expenses[0].notes, undefined);
  assert.deepEqual(mapped.expenses[1].exactSharesMinor, { member: 101 });
  assert.equal(mapped.legs[0].mode, 'train');
  assert.equal(mapped.settlements[0].amountMinor, 50);
  assert.equal(mapTrip({ ...row, trip_invitations: [] }, new Date('2025-01-01T00:00:00Z')).status, 'upcoming');
});

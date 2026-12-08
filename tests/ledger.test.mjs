import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_TRIPS } from '../src/data/sampleTrip.ts';
import { computeMemberBalances } from '../src/domain/balances.ts';
import { tripDay } from '../src/domain/dates.ts';
import { isMemberEligibleByDate, resolveExpenseParticipants } from '../src/domain/eligibility.ts';
import { formatMinorCurrency, getCurrencySymbol, minorToDecimal, parseMinorCurrency } from '../src/domain/money.ts';
import { avatarColors } from '../src/lib/contrast.ts';
import { insertStopAt, moveStop, removeStopById } from '../src/domain/route.ts';
import { computeSimplifiedSettlement } from '../src/domain/settlement.ts';
import { allocatePercentages, computeExpenseSharesMinor } from '../src/domain/splitting.ts';
import { summarizeSpending } from '../src/domain/spending.ts';

const date = '2025-01-02T12:00:00Z';
const members = ['a', 'b', 'c'].map((id) => ({ id, joinedAt: '2025-01-01T00:00:00Z', leftAt: null }));
const receipt = (changes = {}) => ({
  id: 'receipt', title: 'Lunch', amountMinor: 101, category: 'food', occurredAt: date,
  dayNumber: 2, paidByMemberId: 'a', splitType: 'equal', participantIds: ['a', 'b', 'c'],
  ...changes,
});

test('equal splits distribute every minor unit independently of selection order', () => {
  for (const total of [1, 2, 100, 101, Number.MAX_SAFE_INTEGER]) {
    const shares = computeExpenseSharesMinor(receipt({ amountMinor: total }), members);
    assert.equal(Object.values(shares).reduce((sum, amount) => sum + amount, 0), total);
    assert.ok(shares.a >= shares.b && shares.a - shares.c <= 1);
    assert.deepEqual(computeExpenseSharesMinor(receipt({ amountMinor: total, participantIds: ['c', 'b', 'a', 'a'] }), members), shares);
  }
  assert.deepEqual(computeExpenseSharesMinor(receipt({ participantIds: [] }), members), {});
});

test('membership dates, inactive intervals, overrides and saved participants', () => {
  const group = [
    { ...members[0], joinedAt: date },
    { ...members[1], leftAt: date },
    { ...members[2], joinedAt: '2025-01-03T00:00:00Z' },
    { id: 'd', joinedAt: '2025-01-01T00:00:00Z', inactiveWindows: [{ leftAt: '2025-01-02T00:00:00Z', returnedAt: '2025-01-03T00:00:00Z' }] },
  ];
  const expense = receipt({ participantIds: ['a', 'b', 'c', 'd', 'missing', 'a'] });
  assert.deepEqual(resolveExpenseParticipants(expense, group), { includedIds: ['a', 'b'], excludedByWindowIds: ['c', 'd'] });
  assert.deepEqual(resolveExpenseParticipants({ ...expense, adminOverrideIds: ['c', 'missing'] }, group), { includedIds: ['a', 'b', 'c'], excludedByWindowIds: ['d'] });
  assert.equal(isMemberEligibleByDate(group[1], '2025-01-02T12:00:01Z'), false);
  assert.equal(isMemberEligibleByDate(group[3], group[3].inactiveWindows[0].returnedAt), true);
  assert.equal(isMemberEligibleByDate(group[0], 'invalid'), false);
  assert.deepEqual(computeExpenseSharesMinor(receipt({ savedSharesMinor: { c: 101 } }), group), { c: 101 });
  assert.deepEqual(resolveExpenseParticipants({ ...expense, participantIds: ['d'], savedSharesMinor: { d: 101 } }, group),
    { includedIds: ['d'], excludedByWindowIds: [] });
});

test('exact splits require a safe share for every participant and the exact total', () => {
  const expense = receipt({ splitType: 'exact', participantIds: ['a', 'b'], exactSharesMinor: { a: 0, b: 101, c: 50 } });
  assert.deepEqual(computeExpenseSharesMinor(expense, members), { a: 0, b: 101 });
  for (const exactSharesMinor of [{ a: 0 }, { a: 50, b: 50 }, { a: -1, b: 102 }, { a: 0.5, b: 100.5 }, { a: 100, b: 2 }]) {
    assert.deepEqual(computeExpenseSharesMinor({ ...expense, exactSharesMinor }, members), {});
  }
});

test('percentage splits use largest remainders, with deterministic ties and safe large amounts', () => {
  const points = { a: 3333, b: 3333, c: 3334 };
  assert.deepEqual(computeExpenseSharesMinor(receipt({ amountMinor: 2, splitType: 'percentage', percentageBasisPoints: points }), members), { c: 1, a: 1, b: 0 });
  const large = allocatePercentages(Number.MAX_SAFE_INTEGER, ['c', 'b', 'a'], points);
  assert.equal(large.a + large.b + large.c, Number.MAX_SAFE_INTEGER);
  assert.equal(allocatePercentages(10, ['a', 'b'], { a: 5000, b: 4999 }), null);
  assert.equal(allocatePercentages(10, ['a', 'a'], { a: 5000 }), null);
  assert.equal(allocatePercentages(10, ['a', 'b'], { a: 11000, b: -1000 }), null);
});

test('currency input and formatting preserve paise and reject invalid or unsafe amounts', () => {
  for (const [value, minor] of [['0.29', 29], [' .09 ', 9], ['12.5', 1250], ['90071992547409.91', Number.MAX_SAFE_INTEGER]]) {
    assert.equal(parseMinorCurrency(value), minor);
    assert.equal(parseMinorCurrency(minorToDecimal(minor)), minor);
  }
  for (const value of ['', '.', '-1', '1.001', '1e2', '1,000', '90071992547409.92']) {
    assert.equal(parseMinorCurrency(value), null);
  }
  assert.equal(formatMinorCurrency(123456789, 'INR', { showSign: true }), '+₹12,34,567.89');
  assert.equal(formatMinorCurrency(-125, 'EUR'), '-€1,25');
  assert.equal(formatMinorCurrency(100, 'GBP', { alwaysShowDecimals: true }), '£1.00');
  assert.equal(getCurrencySymbol('USD'), '$');
  assert.equal(getCurrencySymbol('unsupported'), '₹');
});

test('traveller avatar captions retain contrast across the journal palette', () => {
  assert.deepEqual(avatarColors('#343F2E'), { backgroundColor: '#343F2E', color: '#FFFDF6' });
  for (const accent of ['#78866B', '#C39C77', '#B96343', '#FFFFFF']) {
    assert.deepEqual(avatarColors(accent), { backgroundColor: accent, color: '#000000' });
  }
  assert.deepEqual(avatarColors('transparent'), avatarColors('#343F2E'));
});

test('partial splits and self-spending only move balances for involved travellers', () => {
  const expenses = [receipt({ participantIds: ['a', 'b'] }), receipt({ paidByMemberId: 'c', participantIds: ['c'] })];
  const balances = computeMemberBalances(members, expenses);
  assert.deepEqual(balances.map(({ paidMinor, consumedMinor, netMinor }) => [paidMinor, consumedMinor, netMinor]), [
    [101, 51, 50], [0, 50, -50], [101, 101, 0],
  ]);
  assert.deepEqual(computeSimplifiedSettlement(balances), [{ fromMemberId: 'b', toMemberId: 'a', amountMinor: 50 }]);
  const partiallyPaid = computeMemberBalances(members, expenses, [{ fromMemberId: 'b', toMemberId: 'a', amountMinor: 30 }]);
  assert.deepEqual(computeSimplifiedSettlement(partiallyPaid), [{ fromMemberId: 'b', toMemberId: 'a', amountMinor: 20 }]);
});

test('settlement cancels circular debts and balances several creditors deterministically', () => {
  const circle = members.map(({ id }, index) => receipt({ paidByMemberId: id, participantIds: [members[(index + 1) % 3].id] }));
  assert.deepEqual(computeSimplifiedSettlement(computeMemberBalances(members, circle)), []);
  const balances = [{ memberId: 'c', netMinor: -50 }, { memberId: 'z', netMinor: 30 }, { memberId: 'a', netMinor: 30 }, { memberId: 'b', netMinor: -10 }];
  const plan = computeSimplifiedSettlement(balances);
  assert.deepEqual(plan, [
    { fromMemberId: 'c', toMemberId: 'a', amountMinor: 30 },
    { fromMemberId: 'c', toMemberId: 'z', amountMinor: 20 },
    { fromMemberId: 'b', toMemberId: 'z', amountMinor: 10 },
  ]);
  assert.deepEqual(computeSimplifiedSettlement([...balances].reverse()), plan);
});

test('personal spending aggregates persisted shares and skips excluded receipts', () => {
  const expenses = [
    receipt({ savedSharesMinor: { a: 60, b: 41 } }),
    receipt({ id: 'hotel', amountMinor: 300, dayNumber: 1, category: 'stay', participantIds: ['a', 'b'] }),
    receipt({ amountMinor: 21, dayNumber: 1, participantIds: ['c'] }),
    receipt({ amountMinor: 8, dayNumber: 2, participantIds: ['b'] }),
  ];
  const personal = summarizeSpending(expenses, members, 'b');
  assert.equal(personal.total, 199);
  assert.deepEqual(personal.categories, [['food', 49], ['stay', 150]]);
  assert.deepEqual(personal.days, [[1, 150], [2, 49]]);
  const trip = summarizeSpending(expenses, members);
  assert.deepEqual(trip.days, [[1, 321], [2, 109]]);
  assert.equal(trip.total, 430);
  assert.equal(trip.biggest.id, 'hotel');
  assert.deepEqual(summarizeSpending([], members, 'b').days, []);
});

test('route insertion respects neighbouring leg modes and keeps the remaining segments connected', () => {
  const stops = ['a', 'b', 'c'].map((id) => ({ id }));
  const legs = [{ id: 'ab', fromStopId: 'a', toStopId: 'b', mode: 'train' }, { id: 'bc', fromStopId: 'b', toStopId: 'c', mode: 'bus' }];
  const inserted = insertStopAt(stops, legs, { id: 'x' }, 1, 'walking');
  assert.deepEqual(inserted.stops.map(({ id, orderIndex }) => [id, orderIndex]), [['a', 0], ['x', 1], ['b', 2], ['c', 3]]);
  assert.deepEqual(inserted.legs.map(({ mode }) => mode), ['walking', 'walking', 'bus']);
  const moved = moveStop(inserted.stops, inserted.legs, 'x', 'down');
  assert.deepEqual(moved.stops.map(({ id }) => id), ['a', 'b', 'x', 'c']);
  assert.deepEqual(removeStopById(inserted.stops, inserted.legs, 'x').legs.map(({ fromStopId, toStopId }) => [fromStopId, toStopId]), [['a', 'b'], ['b', 'c']]);
  assert.equal(tripDay('2025-01-02', '2025-01-04T12:00'), 3);
});

test('the Rajasthan demo balances its ledger and excludes Neha before she joins', () => {
  const rajasthan = SAMPLE_TRIPS.find((trip) => trip.id === 'sample-rajasthan-2026');
  assert.ok(rajasthan?.isSampleData);
  const neha = rajasthan.members.find((member) => member.name === 'Neha Kapoor');
  assert.ok(neha);
  const early = rajasthan.expenses.filter((expense) => !isMemberEligibleByDate(neha, expense.occurredAt));
  assert.ok(early.length > 0);
  for (const expense of early) assert.equal(computeExpenseSharesMinor(expense, rajasthan.members)[neha.id], undefined);
  const balances = computeMemberBalances(rajasthan.members, rajasthan.expenses, rajasthan.settlements);
  assert.equal(balances.reduce((sum, balance) => sum + balance.netMinor, 0), 0);
  assert.equal(summarizeSpending(rajasthan.expenses, rajasthan.members).total, 2_270_000);
});

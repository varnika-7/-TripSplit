import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localDateTime } from '../src/domain/dates.ts';
import { analyzeExpenseDraft, createExpenseDraft } from '../src/domain/expenseDraft.ts';
import { parseStopDraft } from '../src/domain/stopDraft.ts';
import { createDemoTraveller, createDemoTrip, toggleDemoParticipation } from '../src/features/trips/demoTrips.ts';

const early = createDemoTraveller('Early Traveller', '2026-01-01T12:00:00Z', 'admin');
const late = createDemoTraveller('Late Traveller', '2026-01-02T12:00:30Z');
const day = '2026-01-01';
const now = '2026-01-02T12:00:42.123Z';
const members = [early, late];
const draft = (instant = now) => ({ ...createExpenseDraft(members, 'draft', instant), title: '  Cab  ', amount: '1.01' });

test('new receipt preserves the current instant and includes a traveller who joined within the same minute', () => {
  const initial = draft();
  const { validation } = analyzeExpenseDraft(initial, members, day, false);
  assert.equal(validation.ok, true);
  assert.equal(validation.expense.occurredAt, now);
  assert.equal(validation.expense.title, 'Cab');
  assert.deepEqual(new Set(validation.expense.participantIds), new Set([early.id, late.id]));
  assert.deepEqual(Object.values(validation.shares).sort(), [50, 51]);
});

test('expense drafts exclude a late joiner unless an admin explicitly includes them', () => {
  const initial = { ...draft('2026-01-02T11:59:42Z'), selectedIds: [late.id], overrideIds: [late.id] };
  const asMember = analyzeExpenseDraft(initial, members, day, false);
  assert.equal(asMember.participantRows.find(({ member }) => member.id === late.id).eligible, false);
  assert.match(asMember.validation.message, /at least one eligible/);
  const asAdmin = analyzeExpenseDraft(initial, members, day, true).validation;
  assert.equal(asAdmin.ok, true);
  assert.deepEqual(asAdmin.expense.adminOverrideIds, [late.id]);
  assert.deepEqual(asAdmin.shares, { [late.id]: 101 });
});

test('editing a historical receipt preserves its date, stored notes and original override until the date changes', () => {
  const original = {
    id: 'existing', version: 2, title: 'Train', amountMinor: 101, category: 'transport', occurredOn: '2026-01-02', dayNumber: 2,
    occurredAt: '2026-01-02T11:59:45Z', splitType: 'exact', paidByMemberId: early.id, isFixedCost: true,
    participantIds: [early.id, late.id], savedSharesMinor: { [early.id]: 1, [late.id]: 100 },
    exactSharesMinor: { [early.id]: 1, [late.id]: 100 }, adminOverrideIds: [late.id], notes: 'Reserved seats',
  };
  const initial = createExpenseDraft(members, 'unneeded', now, original);
  const unchanged = analyzeExpenseDraft(initial, members, day, false).validation;
  assert.equal(unchanged.ok, true);
  assert.deepEqual(unchanged.expense, {
    ...Object.fromEntries(Object.entries(original).filter(([key]) => key !== 'savedSharesMinor')),
    occurredAt: new Date(original.occurredAt).toISOString(),
    percentageBasisPoints: undefined,
  });
  assert.deepEqual(unchanged.shares, original.savedSharesMinor);

  const changed = analyzeExpenseDraft({ ...initial, localDate: localDateTime(now) }, members, day, false);
  assert.equal(changed.validation.ok, false);
  assert.match(changed.validation.message, /Exact shares/);
  const later = analyzeExpenseDraft({ ...initial, localDate: localDateTime('2026-01-02T12:01:00Z') }, members, day, false).validation;
  assert.equal(later.ok, true);
  assert.deepEqual(later.expense.adminOverrideIds, []);
});

test('the receipt preview and validation agree for percentages and invalid amounts', () => {
  const initial = { ...draft(), splitType: 'percentage', shareInputs: { [early.id]: '60', [late.id]: '40' } };
  const { preview, validation } = analyzeExpenseDraft(initial, members, day, false);
  assert.equal(validation.ok, true);
  assert.deepEqual(preview, { [early.id]: 61, [late.id]: 40 });
  assert.deepEqual(validation.shares, preview);
  assert.deepEqual(validation.expense.percentageBasisPoints, { [early.id]: 6000, [late.id]: 4000 });
  assert.match(analyzeExpenseDraft({ ...initial, shareInputs: {} }, members, day, false).validation.message, /100%/);
  for (const invalid of [{ amount: '0' }, { amount: '1.001' }, { title: ' ' }, { payerId: 'absent' }, { localDate: 'broken' }]) {
    assert.equal(analyzeExpenseDraft({ ...initial, ...invalid }, members, day, false).validation.ok, false);
  }
});

test('itinerary editor validates finite paired coordinates, dates and chronological order', () => {
  const original = {
    name: ' Jaipur ', region: 'Rajasthan', durationLabel: '', arrivalAt: '2026-01-02T10:10:42Z',
    departureAt: '2026-01-02T10:10:59Z', notes: ' Historic site ', lat: 0, lng: 75,
  };
  const fields = {
    ...original, arrivalAt: localDateTime(original.arrivalAt), departureAt: localDateTime(original.departureAt),
    latitude: '0', longitude: '75',
  };
  assert.deepEqual(parseStopDraft(fields, original), { ok: true, fields: {
    name: 'Jaipur', region: 'Rajasthan', durationLabel: 'Stopover', arrivalAt: original.arrivalAt,
    departureAt: original.departureAt, notes: 'Historic site', lat: 0, lng: 75,
  } });
  for (const invalid of [{ latitude: '' }, { latitude: 'NaN' }, { latitude: '91' }, { longitude: 'Infinity' }, { longitude: '-181' }, { name: '' }, { departureAt: '2025-01-02T10:00' }]) {
    assert.equal(parseStopDraft({ ...fields, ...invalid }, original).ok, false);
  }
  const blank = parseStopDraft({ ...fields, region: '', notes: '', latitude: '', longitude: '' });
  assert.equal(blank.fields.region, 'Route Stop');
  assert.equal(blank.fields.notes, 'Added to itinerary.');
});

test('a new demo trip has consistent stop IDs and unknown coordinates, and a returning traveller retains the inactive window', () => {
  const trip = createDemoTrip({ name: 'Weekend', origin: 'Pune', destination: 'Mumbai', startDate: day,
    endDate: '2026-01-03', baseCurrency: 'INR', adminName: '  Ada Lovelace ' });
  const [origin, destination] = trip.stops;
  const [leg] = trip.legs;
  assert.equal(leg.fromStopId, origin.id);
  assert.equal(leg.toStopId, destination.id);
  assert.notEqual(origin.id, destination.id);
  assert.deepEqual([origin.lat, origin.lng, destination.lat, destination.lng], [0, 0, 0, 0]);
  assert.equal(trip.members[0].initials, 'AL');
  assert.equal(trip.members[0].role, 'admin');
  assert.match(trip.inviteCode, /^MUM-[0-9A-F]{8}$/);
  const left = toggleDemoParticipation(late, '2026-01-03T12:00:00Z');
  const returned = toggleDemoParticipation(left, '2026-01-04T12:00:00Z');
  assert.equal(returned.status, 'active');
  assert.equal(returned.leftAt, null);
  assert.deepEqual(returned.inactiveWindows, [{ leftAt: left.leftAt, returnedAt: '2026-01-04T12:00:00Z' }]);
});

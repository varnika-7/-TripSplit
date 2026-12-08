import type { QueryData, SupabaseClient } from '@supabase/supabase-js';
import { localDateTime } from '../domain/dates.ts';
import type { Database, Json } from '../lib/database';
import type { Expense, Trip, TripMember } from '../types/trip';

export function tripArchiveQuery(client: SupabaseClient<Database>) {
  return client.from('trips').select(`
    id, owner_id, version, route_version, ledger_revision, description, archived_at,
    name, origin, destination, start_date, end_date, base_currency, status,
    trip_invitations (code, is_active, expires_at),
    trip_members (id, user_id, role, status, joined_at, left_at, inactive_windows,
      profiles (full_name, email, avatar_initials, accent_color)),
    trip_stops (id, order_index, name, region, arrival_at, departure_at,
      duration_label, notes, lat, lng, is_origin, is_destination),
    transport_segments (id, from_stop_id, to_stop_id, mode, estimated_duration, distance_label, notes),
    expenses (id, version, title, amount_minor, category, occurred_at, occurred_on, day_number,
      paid_by_member_id, split_type, is_fixed_cost, notes,
      expense_participants (member_id, share_minor, percentage_basis_points, is_admin_override)),
    settlement_payments (id, from_member_id, to_member_id, amount_minor, paid_at, recorded_by)
  `).order('created_at', { ascending: false });
}

type TripRow = QueryData<ReturnType<typeof tripArchiveQuery>>[number];

function decodeInactiveWindows(value: Json): TripMember['inactiveWindows'] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((window) => {
    if (window === null || typeof window !== 'object' || Array.isArray(window)) return [];
    const { leftAt, returnedAt } = window;
    if (typeof leftAt !== 'string' || typeof returnedAt !== 'string') return [];
    const left = Date.parse(leftAt);
    const returned = Date.parse(returnedAt);
    return Number.isFinite(left) && Number.isFinite(returned) && left <= returned ? [{ leftAt, returnedAt }] : [];
  });
}

function mapExpense(row: TripRow['expenses'][number]): Expense {
  const participants = row.expense_participants ?? [];
  const shares = Object.fromEntries(participants.map((part) => [part.member_id, Number(part.share_minor)]));
  const overrides = participants.filter((part) => part.is_admin_override).map((part) => part.member_id);
  return {
    id: row.id, version: row.version, title: row.title, amountMinor: Number(row.amount_minor),
    category: row.category, occurredAt: row.occurred_at, occurredOn: row.occurred_on, dayNumber: row.day_number,
    paidByMemberId: row.paid_by_member_id, splitType: row.split_type, isFixedCost: row.is_fixed_cost,
    participantIds: participants.map((part) => part.member_id), savedSharesMinor: shares,
    exactSharesMinor: row.split_type === 'exact' ? shares : undefined,
    percentageBasisPoints: row.split_type === 'percentage'
      ? Object.fromEntries(participants.map((part) => [part.member_id, part.percentage_basis_points ?? 0]))
      : undefined,
    adminOverrideIds: overrides.length > 0 ? overrides : undefined, notes: row.notes || undefined,
  };
}

export function mapTrip(row: TripRow, now: Date): Trip {
  const activeInvite = (row.trip_invitations ?? []).find(
    (invite) => invite.is_active && (!invite.expires_at || Date.parse(invite.expires_at) > now.getTime()),
  );
  const started = row.start_date <= localDateTime(now).slice(0, 10);
  return {
    id: row.id, ownerId: row.owner_id, version: row.version, routeVersion: row.route_version, ledgerRevision: row.ledger_revision,
    name: row.name, origin: row.origin, destination: row.destination, description: row.description, archivedAt: row.archived_at,
    baseCurrency: row.base_currency, startDate: row.start_date, endDate: row.end_date, inviteCode: activeInvite?.code ?? '',
    status: row.status === 'upcoming' && started ? 'ongoing' : row.status, isSampleData: false,
    members: (row.trip_members ?? []).map((member) => ({
      id: member.id, userId: member.user_id, name: member.profiles?.full_name ?? 'Traveller',
      email: member.profiles?.email ?? '', initials: member.profiles?.avatar_initials ?? 'TR',
      accentColor: member.profiles?.accent_color ?? '#343F2E', role: member.role,
      status: member.status, joinedAt: member.joined_at, leftAt: member.left_at,
      inactiveWindows: decodeInactiveWindows(member.inactive_windows),
    })),
    stops: [...(row.trip_stops ?? [])].sort((a, b) => a.order_index - b.order_index).map((stop) => ({
      id: stop.id, orderIndex: stop.order_index, name: stop.name, region: stop.region,
      arrivalAt: stop.arrival_at ?? `${row.start_date}T08:00`, departureAt: stop.departure_at ?? `${row.start_date}T09:00`,
      durationLabel: stop.duration_label, notes: stop.notes, lat: stop.lat, lng: stop.lng,
      isOrigin: stop.is_origin, isDestination: stop.is_destination,
    })),
    legs: (row.transport_segments ?? []).map((leg) => ({
      id: leg.id, fromStopId: leg.from_stop_id, toStopId: leg.to_stop_id, mode: leg.mode,
      estimatedDuration: leg.estimated_duration, distanceLabel: leg.distance_label, notes: leg.notes || undefined,
    })),
    expenses: (row.expenses ?? []).map(mapExpense),
    settlements: (row.settlement_payments ?? []).map((payment) => ({
      id: payment.id, fromMemberId: payment.from_member_id, toMemberId: payment.to_member_id,
      amountMinor: Number(payment.amount_minor), paidAt: payment.paid_at, recordedBy: payment.recorded_by,
    })),
  };
}

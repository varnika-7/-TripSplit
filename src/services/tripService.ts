import { requireSupabase, supabase } from '../lib/supabase';
import type { CreateTripInput, Expense, MemberRole, MemberStatus, RouteLeg, RouteStop, SettlementTransfer, Trip, TripDetails, TripStatus } from '../types/trip';
import { mapTrip, tripArchiveQuery } from './tripQuery';

const REALTIME_REFRESH_DELAY_MS = 120;

function requireVersion(version: number | undefined, record: string): number {
  if (version === undefined) throw new Error('Refresh the ' + record + ' before saving changes.');
  return version;
}

export async function fetchMyTrips(userId: string): Promise<Trip[]> {
  const { data, error } = await tripArchiveQuery(requireSupabase());
  if (error) throw new Error(error.message);
  const now = new Date();
  return data.filter((trip) => trip.trip_members.some((member) => member.user_id === userId))
    .map((trip) => mapTrip(trip, now));
}

export async function createTripInSupabase(input: Omit<CreateTripInput, 'adminName'>): Promise<{ tripId: string; inviteCode: string }> {
  const client = requireSupabase();

  const { data, error } = await client.rpc('create_trip_with_setup', {
    p_name: input.name,
    p_origin: input.origin,
    p_destination: input.destination,
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_base_currency: input.baseCurrency,
  });

  if (error) {
    throw new Error(error.message);
  }

  if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.trip_id !== 'string' || typeof data.invite_code !== 'string') {
    throw new Error('The ledger returned an invalid trip invitation.');
  }
  return { tripId: data.trip_id, inviteCode: data.invite_code };
}

export async function joinTripInSupabase(
  code: string
): Promise<{ tripId: string; alreadyMember: boolean }> {
  const client = requireSupabase();

  const { data, error } = await client.rpc('join_trip_by_code', {
    p_code: code.trim(),
  });

  if (error) {
    throw new Error(error.message);
  }

  if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.trip_id !== 'string' || typeof data.already_member !== 'boolean') {
    throw new Error('The ledger returned an invalid membership response.');
  }
  return { tripId: data.trip_id, alreadyMember: data.already_member };
}

export async function updateMemberRoleInSupabase(
  tripId: string,
  memberId: string,
  role: MemberRole
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('admin_update_member_role', {
    p_trip_id: tripId,
    p_member_id: memberId,
    p_role: role,
  });
  if (error) throw new Error(error.message);
}

export async function setMemberStatusInSupabase(
  tripId: string,
  memberId: string,
  status: MemberStatus
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('admin_set_member_status', {
    p_trip_id: tripId,
    p_member_id: memberId,
    p_status: status,
  });
  if (error) throw new Error(error.message);
}

export async function setTripStatusInSupabase(
  tripId: string,
  status: TripStatus
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('admin_set_trip_status', {
    p_trip_id: tripId,
    p_status: status,
  });
  if (error) throw new Error(error.message);
}

export async function saveTripRoute(trip: Trip, stops: RouteStop[], legs: RouteLeg[]): Promise<void> {
  const legsByOrigin = new Map(legs.map((leg) => [leg.fromStopId, leg]));
  const orderedLegs = stops.slice(1).map((stop, index) => {
    const origin = stops[index];
    const leg = origin && legsByOrigin.get(origin.id);
    if (leg?.toStopId !== stop.id) throw new Error('Each pair of stops needs a travel mode.');
    return leg;
  });
  const { error } = await requireSupabase().rpc('save_trip_route', {
    p_trip_id: trip.id,
    p_version: requireVersion(trip.routeVersion, 'itinerary'),
    p_stops: stops.map((stop) => ({
      id: stop.id,
      name: stop.name,
      region: stop.region,
      arrival_at: new Date(stop.arrivalAt).toISOString(),
      departure_at: new Date(stop.departureAt).toISOString(),
      duration_label: stop.durationLabel,
      notes: stop.notes,
      lat: stop.lat,
      lng: stop.lng,
    })),
    p_legs: orderedLegs.map((leg) => ({
      mode: leg.mode,
      estimated_duration: leg.estimatedDuration,
      distance_label: leg.distanceLabel,
      notes: leg.notes,
    })),
  });
  if (error) throw new Error(error.message);
}

export async function saveTripExpense(tripId: string, expense: Expense, expectedUserId?: string): Promise<void> {
  const { error } = await requireSupabase().rpc('save_trip_expense', {
    p_trip_id: tripId,
    p_expense_id: expense.id,
    p_version: expense.version ?? null,
    p_expense: {
      expected_user_id: expectedUserId,
      title: expense.title,
      amount_minor: expense.amountMinor,
      category: expense.category,
      occurred_at: new Date(expense.occurredAt).toISOString(),
      occurred_on: expense.occurredOn,
      paid_by_member_id: expense.paidByMemberId,
      split_type: expense.splitType,
      is_fixed_cost: expense.isFixedCost,
      notes: expense.notes,
    },
    p_participants: expense.participantIds.map((id) => ({
      member_id: id,
      share_minor: expense.exactSharesMinor?.[id],
      percentage_basis_points: expense.percentageBasisPoints?.[id],
      is_admin_override: expense.adminOverrideIds?.includes(id) ?? false,
    })),
  });
  if (error) throw new Error(error.message);
}

export async function deleteTripExpense(tripId: string, expense: Expense): Promise<void> {
  const { error } = await requireSupabase().rpc('delete_trip_expense', {
    p_trip_id: tripId,
    p_expense_id: expense.id,
    p_version: requireVersion(expense.version, 'receipt'),
  });
  if (error) throw new Error(error.message);
}

export function subscribeToTrips(onChange: () => void): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let timer: ReturnType<typeof setTimeout>;
  const scheduleRefresh = () => {
    clearTimeout(timer);
    timer = setTimeout(onChange, REALTIME_REFRESH_DELAY_MS);
  };
  const channel = client.channel('trip-archive')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_members' }, scheduleRefresh)
    .subscribe((status) => { if (status === 'SUBSCRIBED') onChange(); });
  return () => { clearTimeout(timer); void client.removeChannel(channel); };
}

export async function saveTripSettings(trip: Trip, details: TripDetails): Promise<void> {
  const { error } = await requireSupabase().rpc('owner_edit_trip', {
    p_trip_id: trip.id, p_version: requireVersion(trip.version, 'trip'),
    p_route_version: requireVersion(trip.routeVersion, 'itinerary'), p_details: details,
  });
  if (error) throw new Error(error.message);
}

export type TripManagementAction = 'archive' | 'restore' | 'transfer' | 'leave' | 'delete';

export async function manageTrip(trip: Trip, action: TripManagementAction, memberId?: string) {
  const client = requireSupabase();
  const tripId = { p_trip_id: trip.id };
  if (action === 'leave') {
    const { error } = await client.rpc('member_leave_trip', tripId);
    if (error) throw new Error(error.message);
    return;
  }
  const base = { ...tripId, p_version: requireVersion(trip.version, 'trip') };
  if (action === 'transfer' && !memberId) throw new Error('Choose a traveller to transfer ownership.');
  const { error } = await (
    action === 'delete' ? client.rpc('owner_delete_trip', { ...base, p_ledger_revision: requireVersion(trip.ledgerRevision, 'ledger') }) :
    action === 'transfer' && memberId ? client.rpc('owner_transfer_trip', { ...base, p_member_id: memberId }) :
    client.rpc('owner_set_trip_archived', { ...base, p_archived: action === 'archive' })
  );
  if (error) throw new Error(error.message);
}

export async function recordTripPayment(trip: Trip, transfer: SettlementTransfer, id: string) {
  const { error } = await requireSupabase().rpc('record_trip_payment', {
    p_trip_id: trip.id, p_id: id, p_revision: requireVersion(trip.ledgerRevision, 'ledger'),
    p_from: transfer.fromMemberId, p_to: transfer.toMemberId, p_amount: transfer.amountMinor,
  });
  if (error) throw new Error(error.message);
}

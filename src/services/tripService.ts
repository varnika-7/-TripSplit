import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { localDateTime } from '../domain/dates';
import type {
  CurrencyCode,
  Expense,
  ExpenseCategory,
  MemberRole,
  MemberStatus,
  RouteLeg,
  RouteStop,
  SplitType,
  SettlementTransfer,
  TravelMode,
  Trip,
  TripDetails,
  TripMember,
  TripStatus,
} from '../types/trip';

function requireClient() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase client is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local.'
    );
  }
  return supabase;
}

interface RawProfile {
  id: string;
  full_name: string;
  email: string;
  avatar_initials: string;
  accent_color: string;
}

interface RawMember {
  id: string;
  trip_id: string;
  user_id: string;
  role: MemberRole;
  status: MemberStatus;
  joined_at: string;
  left_at: string | null;
  inactive_windows: TripMember['inactiveWindows'];
  profiles: RawProfile | RawProfile[] | null;
}

interface RawStop {
  id: string;
  trip_id: string;
  order_index: number;
  name: string;
  region: string;
  arrival_at: string | null;
  departure_at: string | null;
  duration_label: string;
  notes: string;
  lat: number;
  lng: number;
  is_origin: boolean;
  is_destination: boolean;
}

interface RawSegment {
  id: string;
  trip_id: string;
  from_stop_id: string;
  to_stop_id: string;
  mode: TravelMode;
  estimated_duration: string;
  distance_label: string;
  notes: string;
}

interface RawExpenseParticipant {
  percentage_basis_points: number | null;
  expense_id: string;
  member_id: string;
  share_minor: number | string;
  is_admin_override: boolean;
}

interface RawExpense {
  version: number;
  id: string;
  trip_id: string;
  title: string;
  amount_minor: number | string;
  category: ExpenseCategory;
  occurred_at: string;
  occurred_on: string;
  day_number: number;
  paid_by_member_id: string;
  split_type: SplitType;
  is_fixed_cost: boolean;
  notes: string;
  expense_participants: RawExpenseParticipant[] | null;
}

interface RawInvitation {
  trip_id: string;
  code: string;
  is_active: boolean;
  expires_at: string | null;
}

interface RawTrip {
  owner_id: string;
  description: string;
  archived_at: string | null;
  ledger_revision: number;
  settlement_payments: { id: string; from_member_id: string; to_member_id: string; amount_minor: number | string; paid_at: string; recorded_by: string }[];
  version: number;
  route_version: number;
  id: string;
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  base_currency: CurrencyCode;
  status: TripStatus;
  trip_members: RawMember[] | null;
  trip_invitations: RawInvitation[] | null;
  trip_stops: RawStop[] | null;
  transport_segments: RawSegment[] | null;
  expenses: RawExpense[] | null;
}

function unwrapProfile(p: RawProfile | RawProfile[] | null): RawProfile | null {
  if (!p) return null;
  return Array.isArray(p) ? p[0] ?? null : p;
}

function mapRawTrip(raw: RawTrip): Trip {
  const activeInvite =
    (raw.trip_invitations ?? []).find((inv) => inv.is_active && (!inv.expires_at || Date.parse(inv.expires_at) > Date.now()));

  const members: TripMember[] = (raw.trip_members ?? []).map((m) => {
    const profile = unwrapProfile(m.profiles);
    return {
      id: m.id,
      userId: m.user_id,
      name: profile?.full_name ?? 'Traveller',
      email: profile?.email ?? '',
      initials: profile?.avatar_initials ?? 'TR',
      accentColor: profile?.accent_color ?? '#343F2E',
      role: m.role,
      status: m.status,
      joinedAt: m.joined_at,
      leftAt: m.left_at,
      inactiveWindows: m.inactive_windows,
    };
  });

  const stops: RouteStop[] = [...(raw.trip_stops ?? [])]
    .sort((a, b) => a.order_index - b.order_index)
    .map((s) => ({
      id: s.id,
      orderIndex: s.order_index,
      name: s.name,
      region: s.region,
      arrivalAt: s.arrival_at ?? `${raw.start_date}T08:00`,
      departureAt: s.departure_at ?? `${raw.start_date}T09:00`,
      durationLabel: s.duration_label,
      notes: s.notes,
      lat: Number(s.lat) || 0,
      lng: Number(s.lng) || 0,
      isOrigin: s.is_origin,
      isDestination: s.is_destination,
    }));

  const legs: RouteLeg[] = (raw.transport_segments ?? []).map((seg) => ({
    id: seg.id,
    fromStopId: seg.from_stop_id,
    toStopId: seg.to_stop_id,
    mode: seg.mode,
    estimatedDuration: seg.estimated_duration,
    distanceLabel: seg.distance_label,
    notes: seg.notes || undefined,
  }));

  const expenses: Expense[] = (raw.expenses ?? []).map((exp) => {
    const parts = exp.expense_participants ?? [];
    const exactSharesMinor: Record<string, number> = {};
    const adminOverrideIds: string[] = [];

    for (const p of parts) {
      exactSharesMinor[p.member_id] = Number(p.share_minor);
      if (p.is_admin_override) {
        adminOverrideIds.push(p.member_id);
      }
    }

    return {
      id: exp.id,
      version: exp.version,
      savedSharesMinor: exactSharesMinor,
      title: exp.title,
      amountMinor: Number(exp.amount_minor),
      category: exp.category,
      occurredAt: exp.occurred_at,
      occurredOn: exp.occurred_on,
      dayNumber: exp.day_number,
      paidByMemberId: exp.paid_by_member_id,
      splitType: exp.split_type,
      percentageBasisPoints: exp.split_type === 'percentage' ? Object.fromEntries(parts.map((part) => [part.member_id, part.percentage_basis_points ?? 0])) : undefined,
      isFixedCost: exp.is_fixed_cost,
      participantIds: parts.map((p) => p.member_id),
      exactSharesMinor:
        exp.split_type === 'exact' ? exactSharesMinor : undefined,
      adminOverrideIds:
        adminOverrideIds.length > 0 ? adminOverrideIds : undefined,
      notes: exp.notes || undefined,
    };
  });

  return {
    id: raw.id,
    routeVersion: raw.route_version,
    ownerId: raw.owner_id,
    description: raw.description,
    archivedAt: raw.archived_at,
    ledgerRevision: raw.ledger_revision,
    settlements: (raw.settlement_payments ?? []).map((payment) => ({
      id: payment.id, fromMemberId: payment.from_member_id, toMemberId: payment.to_member_id,
      amountMinor: Number(payment.amount_minor), paidAt: payment.paid_at, recordedBy: payment.recorded_by,
    })),
    version: raw.version,
    name: raw.name,
    origin: raw.origin,
    destination: raw.destination,
    startDate: raw.start_date,
    endDate: raw.end_date,
    baseCurrency: raw.base_currency,
    inviteCode: activeInvite?.code ?? '',
    status: raw.status === 'upcoming' && raw.start_date <= localDateTime(new Date()).slice(0, 10) ? 'ongoing' : raw.status,
    isSampleData: false,
    members,
    stops,
    legs,
    expenses,
  };
}

export async function fetchMyTrips(userId: string): Promise<Trip[]> {
  const client = requireClient();

  const { data, error } = await client
    .from('trips')
    .select(
      `
      id,
      route_version,
      owner_id,
      description,
      archived_at,
      ledger_revision,
      settlement_payments (id, from_member_id, to_member_id, amount_minor, paid_at, recorded_by),
      version,
      name,
      origin,
      destination,
      start_date,
      end_date,
      base_currency,
      status,
      trip_invitations (
        trip_id,
        code,
        is_active,
        expires_at
      ),
      trip_members (
        id,
        trip_id,
        user_id,
        role,
        status,
        joined_at,
        left_at,
        inactive_windows,
        profiles (
          id,
          full_name,
          email,
          avatar_initials,
          accent_color
        )
      ),
      trip_stops (
        id,
        trip_id,
        order_index,
        name,
        region,
        arrival_at,
        departure_at,
        duration_label,
        notes,
        lat,
        lng,
        is_origin,
        is_destination
      ),
      transport_segments (
        id,
        trip_id,
        from_stop_id,
        to_stop_id,
        mode,
        estimated_duration,
        distance_label,
        notes
      ),
      expenses (
        id,
        version,
        trip_id,
        title,
        amount_minor,
        category,
        occurred_at,
        occurred_on,
        day_number,
        paid_by_member_id,
        split_type,
        is_fixed_cost,
        notes,
        expense_participants (
          expense_id,
          member_id,
          share_minor,
          percentage_basis_points,
          is_admin_override
        )
      )
    `
    )
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as unknown as RawTrip[])
    .filter((trip) => trip.trip_members?.some((member) => member.user_id === userId))
    .map(mapRawTrip);
}

export async function createTripInSupabase(input: {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: CurrencyCode;
}): Promise<{ tripId: string; inviteCode: string }> {
  const client = requireClient();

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

  const payload = data as { trip_id: string; invite_code: string };
  return {
    tripId: payload.trip_id,
    inviteCode: payload.invite_code,
  };
}

export async function joinTripInSupabase(
  code: string
): Promise<{ tripId: string; alreadyMember: boolean }> {
  const client = requireClient();

  const { data, error } = await client.rpc('join_trip_by_code', {
    p_code: code.trim(),
  });

  if (error) {
    throw new Error(error.message);
  }

  const payload = data as { trip_id: string; already_member: boolean };
  return {
    tripId: payload.trip_id,
    alreadyMember: Boolean(payload.already_member),
  };
}

export async function updateMemberRoleInSupabase(
  tripId: string,
  memberId: string,
  role: MemberRole
): Promise<void> {
  const client = requireClient();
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
  const client = requireClient();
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
  const client = requireClient();
  const { error } = await client.rpc('admin_set_trip_status', {
    p_trip_id: tripId,
    p_status: status,
  });
  if (error) throw new Error(error.message);
}

export async function saveTripRoute(trip: Trip, stops: RouteStop[], legs: RouteLeg[]): Promise<void> {
  const legsByOrigin = new Map(legs.map((leg) => [leg.fromStopId, leg]));
  const orderedLegs = stops.slice(1).map((stop, index) => {
    const leg = legsByOrigin.get(stops[index].id);
    if (leg?.toStopId !== stop.id) throw new Error('Each pair of stops needs a travel mode.');
    return leg;
  });
  const { error } = await requireClient().rpc('save_trip_route', {
    p_trip_id: trip.id,
    p_version: trip.routeVersion,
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
  const { error } = await requireClient().rpc('save_trip_expense', {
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
  const { error } = await requireClient().rpc('delete_trip_expense', {
    p_trip_id: tripId,
    p_expense_id: expense.id,
    p_version: expense.version,
  });
  if (error) throw new Error(error.message);
}

export function subscribeToTrips(onChange: () => void): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let timer: ReturnType<typeof setTimeout>;
  const scheduleRefresh = () => {
    clearTimeout(timer);
    timer = setTimeout(onChange, 120);
  };
  const channel = client.channel('trip-archive')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_members' }, scheduleRefresh)
    .subscribe((status) => { if (status === 'SUBSCRIBED') onChange(); });
  return () => { clearTimeout(timer); void client.removeChannel(channel); };
}

export async function saveTripSettings(trip: Trip, details: TripDetails): Promise<void> {
  const { error } = await requireClient().rpc('owner_edit_trip', {
    p_trip_id: trip.id, p_version: trip.version, p_route_version: trip.routeVersion, p_details: details,
  });
  if (error) throw new Error(error.message);
}

export type TripManagementAction = 'archive' | 'restore' | 'transfer' | 'leave' | 'delete';

export async function manageTrip(trip: Trip, action: TripManagementAction, memberId?: string) {
  const base = { p_trip_id: trip.id, p_version: trip.version };
  const operations = {
    archive: ['owner_set_trip_archived', { ...base, p_archived: true }],
    restore: ['owner_set_trip_archived', { ...base, p_archived: false }],
    transfer: ['owner_transfer_trip', { ...base, p_member_id: memberId }],
    leave: ['member_leave_trip', { p_trip_id: trip.id }],
    delete: ['owner_delete_trip', { ...base, p_ledger_revision: trip.ledgerRevision }],
  } as const;
  const [functionName, args] = operations[action];
  const { error } = await requireClient().rpc(functionName, args);
  if (error) throw new Error(error.message);
}

export async function recordTripPayment(trip: Trip, transfer: SettlementTransfer, id: string) {
  const { error } = await requireClient().rpc('record_trip_payment', {
    p_trip_id: trip.id, p_id: id, p_revision: trip.ledgerRevision,
    p_from: transfer.fromMemberId, p_to: transfer.toMemberId, p_amount: transfer.amountMinor,
  });
  if (error) throw new Error(error.message);
}

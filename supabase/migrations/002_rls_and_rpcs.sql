-- ============================================================================
-- TripSplit Phase 2 Migration 002: Row-Level Security & Transactional RPCs
-- Execute AFTER 001_initial_schema.sql in Supabase SQL Editor.
-- ============================================================================

-- Security-definer membership helpers (prevents recursive RLS evaluation)
create or replace function public.is_trip_member(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trip_members
    where trip_id = p_trip_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_trip_admin(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trip_members
    where trip_id = p_trip_id
      and user_id = auth.uid()
      and role = 'admin'
      and status = 'active'
  );
$$;

create or replace function public.shares_trip_with(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_other_user_id = auth.uid()
    or exists (
      select 1
      from public.trip_members tm_me
      join public.trip_members tm_other on tm_me.trip_id = tm_other.trip_id
      where tm_me.user_id = auth.uid()
        and tm_other.user_id = p_other_user_id
    );
$$;

-- Enable Row Level Security on all tables
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_invitations enable row level security;
alter table public.trip_stops enable row level security;
alter table public.transport_segments enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_participants enable row level security;

-- 1. Profiles Policies
drop policy if exists "profiles_select_shared" on public.profiles;
create policy "profiles_select_shared" on public.profiles
  for select using (public.shares_trip_with(id));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

-- 2. Trips Policies
drop policy if exists "trips_select_member" on public.trips;
create policy "trips_select_member" on public.trips
  for select using (public.is_trip_member(id));

drop policy if exists "trips_insert_authenticated" on public.trips;
create policy "trips_insert_authenticated" on public.trips
  for insert with check (auth.uid() = created_by);

drop policy if exists "trips_update_admin" on public.trips;
create policy "trips_update_admin" on public.trips
  for update using (public.is_trip_admin(id))
  with check (public.is_trip_admin(id));

drop policy if exists "trips_delete_admin" on public.trips;
create policy "trips_delete_admin" on public.trips
  for delete using (public.is_trip_admin(id));

-- 3. Trip Members Policies (Only authorized admins manage roles/membership)
drop policy if exists "trip_members_select_member" on public.trip_members;
create policy "trip_members_select_member" on public.trip_members
  for select using (public.is_trip_member(trip_id));

drop policy if exists "trip_members_insert_admin" on public.trip_members;
create policy "trip_members_insert_admin" on public.trip_members
  for insert with check (public.is_trip_admin(trip_id));

drop policy if exists "trip_members_update_admin" on public.trip_members;
create policy "trip_members_update_admin" on public.trip_members
  for update using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

drop policy if exists "trip_members_delete_admin" on public.trip_members;
create policy "trip_members_delete_admin" on public.trip_members
  for delete using (public.is_trip_admin(trip_id));

-- 4. Trip Invitations Policies
drop policy if exists "trip_invitations_select_member" on public.trip_invitations;
create policy "trip_invitations_select_member" on public.trip_invitations
  for select using (public.is_trip_member(trip_id));

drop policy if exists "trip_invitations_manage_admin" on public.trip_invitations;
create policy "trip_invitations_manage_admin" on public.trip_invitations
  for all using (public.is_trip_admin(trip_id))
  with check (public.is_trip_admin(trip_id));

-- 5. Trip Stops Policies (Trip members collaborate on route)
drop policy if exists "trip_stops_select_member" on public.trip_stops;
create policy "trip_stops_select_member" on public.trip_stops
  for select using (public.is_trip_member(trip_id));

drop policy if exists "trip_stops_modify_member" on public.trip_stops;
create policy "trip_stops_modify_member" on public.trip_stops
  for all using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));

-- 6. Transport Segments Policies
drop policy if exists "transport_segments_select_member" on public.transport_segments;
create policy "transport_segments_select_member" on public.transport_segments
  for select using (public.is_trip_member(trip_id));

drop policy if exists "transport_segments_modify_member" on public.transport_segments;
create policy "transport_segments_modify_member" on public.transport_segments
  for all using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));

-- 7. Expenses & Expense Participants Policies
drop policy if exists "expenses_select_member" on public.expenses;
create policy "expenses_select_member" on public.expenses
  for select using (public.is_trip_member(trip_id));

drop policy if exists "expenses_modify_member" on public.expenses;
create policy "expenses_modify_member" on public.expenses
  for all using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));

drop policy if exists "expense_participants_select_member" on public.expense_participants;
create policy "expense_participants_select_member" on public.expense_participants
  for select using (public.is_trip_member(trip_id));

drop policy if exists "expense_participants_modify_member" on public.expense_participants;
create policy "expense_participants_modify_member" on public.expense_participants
  for all using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));

-- ============================================================================
-- Transactional RPCs (Single ACID Transaction per Operation)
-- ============================================================================

-- A. Create Trip + Admin Membership + Invitation Code + Origin/Destination Stops
create or replace function public.create_trip_with_setup(
  p_name text,
  p_origin text,
  p_destination text,
  p_start_date date,
  p_end_date date,
  p_base_currency text default 'INR'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_trip_id uuid;
  v_origin_stop_id uuid;
  v_dest_stop_id uuid;
  v_code text;
  v_prefix text;
  v_status text;
  v_email text;
  v_name text;
  v_initials text;
begin
  if v_user_id is null then
    raise exception 'Authentication required to create a trip.';
  end if;

  if p_end_date < p_start_date then
    raise exception 'End date must be on or after start date.';
  end if;

  -- Ensure profile row exists even if user existed before trigger setup
  select email,
         coalesce(nullif(trim(raw_user_meta_data ->> 'full_name'), ''), split_part(email, '@', 1))
    into v_email, v_name
  from auth.users
  where id = v_user_id;

  v_initials := upper(left(coalesce(v_name, 'TR'), 2));
  insert into public.profiles (id, full_name, email, avatar_initials)
  values (v_user_id, coalesce(v_name, 'Organiser'), coalesce(v_email, ''), v_initials)
  on conflict (id) do nothing;

  v_status := case
    when current_date < p_start_date then 'upcoming'
    when current_date > p_end_date then 'completed'
    else 'ongoing'
  end;

  insert into public.trips (
    name, origin, destination, start_date, end_date, base_currency, status, created_by
  )
  values (
    trim(p_name), trim(p_origin), trim(p_destination), p_start_date, p_end_date,
    upper(coalesce(p_base_currency, 'INR')), v_status, v_user_id
  )
  returning id into v_trip_id;

  -- Creator automatically becomes Trip Admin
  insert into public.trip_members (trip_id, user_id, role, status, joined_at)
  values (v_trip_id, v_user_id, 'admin', 'active', now());

  -- Unique invitation code
  v_prefix := upper(regexp_replace(coalesce(p_destination, 'TRP'), '[^A-Za-z]', '', 'g'));
  v_prefix := rpad(left(coalesce(nullif(v_prefix, ''), 'TRP'), 3), 3, 'X');
  v_code := v_prefix || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 4));

  insert into public.trip_invitations (trip_id, code, created_by, is_active)
  values (v_trip_id, v_code, v_user_id, true);

  -- Initial origin & destination stops + connecting transport segment
  insert into public.trip_stops (
    trip_id, order_index, name, region, arrival_at, departure_at, duration_label, notes, is_origin
  )
  values (
    v_trip_id, 0, trim(p_origin), 'Origin',
    (p_start_date::text || 'T08:00:00Z')::timestamptz,
    (p_start_date::text || 'T09:00:00Z')::timestamptz,
    'Departure', 'Starting point of the journey.', true
  )
  returning id into v_origin_stop_id;

  insert into public.trip_stops (
    trip_id, order_index, name, region, arrival_at, departure_at, duration_label, notes, is_destination
  )
  values (
    v_trip_id, 1, trim(p_destination), 'Destination',
    (p_end_date::text || 'T12:00:00Z')::timestamptz,
    (p_end_date::text || 'T18:00:00Z')::timestamptz,
    'Arrival', 'Final destination.', true
  )
  returning id into v_dest_stop_id;

  insert into public.transport_segments (
    trip_id, from_stop_id, to_stop_id, mode, estimated_duration, distance_label
  )
  values (v_trip_id, v_origin_stop_id, v_dest_stop_id, 'train', 'TBD', 'Main leg');

  return jsonb_build_object(
    'trip_id', v_trip_id,
    'invite_code', v_code
  );
end;
$$;

-- B. Join Trip via Invite Code (Records exact joined_at timestamp)
create or replace function public.join_trip_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_inv record;
  v_existing record;
  v_email text;
  v_name text;
begin
  if v_user_id is null then
    raise exception 'Please sign in before joining a trip.';
  end if;

  select *
    into v_inv
  from public.trip_invitations
  where upper(code) = upper(trim(p_code))
    and is_active = true
    and (expires_at is null or expires_at > now())
  limit 1;

  if not found then
    raise exception 'Invalid or expired trip invitation code.';
  end if;

  select email,
         coalesce(nullif(trim(raw_user_meta_data ->> 'full_name'), ''), split_part(email, '@', 1))
    into v_email, v_name
  from auth.users
  where id = v_user_id;

  insert into public.profiles (id, full_name, email, avatar_initials)
  values (v_user_id, coalesce(v_name, 'Traveller'), coalesce(v_email, ''), upper(left(coalesce(v_name, 'TR'), 2)))
  on conflict (id) do nothing;

  select *
    into v_existing
  from public.trip_members
  where trip_id = v_inv.trip_id
    and user_id = v_user_id;

  if found then
    if v_existing.status = 'left' then
      update public.trip_members
      set status = 'active',
          left_at = null
      where id = v_existing.id;
    end if;
    return jsonb_build_object('trip_id', v_inv.trip_id, 'already_member', true);
  end if;

  insert into public.trip_members (trip_id, user_id, role, status, joined_at)
  values (v_inv.trip_id, v_user_id, 'member', 'active', now());

  return jsonb_build_object('trip_id', v_inv.trip_id, 'already_member', false);
end;
$$;

-- C. Admin-only Membership, Role & Trip Closure RPCs
create or replace function public.admin_update_member_role(
  p_trip_id uuid,
  p_member_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_count integer;
begin
  if not public.is_trip_admin(p_trip_id) then
    raise exception 'Only an active Trip Admin can change member roles.';
  end if;

  if p_role not in ('admin', 'member') then
    raise exception 'Invalid role.';
  end if;

  if p_role = 'member' then
    select count(*) into v_admin_count
    from public.trip_members
    where trip_id = p_trip_id and role = 'admin' and status = 'active' and id <> p_member_id;

    if v_admin_count = 0 then
      raise exception 'A trip must retain at least one active Trip Admin.';
    end if;
  end if;

  update public.trip_members
  set role = p_role
  where id = p_member_id and trip_id = p_trip_id;
end;
$$;

create or replace function public.admin_set_member_status(
  p_trip_id uuid,
  p_member_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_count integer;
begin
  if not public.is_trip_admin(p_trip_id) then
    raise exception 'Only an active Trip Admin can manage member participation.';
  end if;

  if p_status not in ('active', 'left') then
    raise exception 'Invalid status.';
  end if;

  if p_status = 'left' then
    select count(*) into v_admin_count
    from public.trip_members
    where trip_id = p_trip_id and role = 'admin' and status = 'active' and id <> p_member_id;

    if v_admin_count = 0 then
      raise exception 'Cannot mark the sole active Trip Admin as left.';
    end if;
  end if;

  update public.trip_members
  set status = p_status,
      left_at = case when p_status = 'left' then now() else null end
  where id = p_member_id and trip_id = p_trip_id;
end;
$$;

create or replace function public.admin_set_trip_status(
  p_trip_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_trip_admin(p_trip_id) then
    raise exception 'Only an active Trip Admin can close or reopen the trip.';
  end if;

  if p_status not in ('upcoming', 'ongoing', 'completed') then
    raise exception 'Invalid trip status.';
  end if;

  update public.trips
  set status = p_status,
      closed_at = case when p_status = 'completed' then now() else null end,
      updated_at = now(),
      version = version + 1
  where id = p_trip_id;
end;
$$;

grant execute on function public.create_trip_with_setup(text, text, text, date, date, text) to authenticated;
grant execute on function public.join_trip_by_code(text) to authenticated;
grant execute on function public.admin_update_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.admin_set_member_status(uuid, uuid, text) to authenticated;
grant execute on function public.admin_set_trip_status(uuid, text) to authenticated;

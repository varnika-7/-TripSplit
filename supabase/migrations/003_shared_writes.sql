-- All shared route and expense writes run atomically through these RPCs.
alter table public.trips add column if not exists route_version integer not null default 1;
alter table public.expenses add column if not exists version integer not null default 1;
alter table public.expenses add column if not exists occurred_on date;
update public.expenses set occurred_on = (occurred_at at time zone 'UTC')::date where occurred_on is null;
alter table public.expenses alter column occurred_on set not null;
alter table public.trip_members add column if not exists inactive_windows jsonb not null default '[]'::jsonb;

-- Keep historical reads available to former members, but restrict edits to active members.
drop policy if exists "trip_stops_modify_member" on public.trip_stops;
drop policy if exists "transport_segments_modify_member" on public.transport_segments;
drop policy if exists "expenses_modify_member" on public.expenses;
drop policy if exists "expense_participants_modify_member" on public.expense_participants;
revoke insert, update, delete on public.trips, public.trip_members, public.trip_stops,
  public.transport_segments, public.expenses, public.expense_participants from public, anon, authenticated;

create or replace function public.lock_editable_trip(p_trip_id uuid)
returns public.trips language plpgsql security definer set search_path = '' as $$
declare
  v_trip public.trips;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found or not exists (
    select 1 from public.trip_members
    where trip_id = p_trip_id and user_id = auth.uid() and status = 'active'
  ) then
    raise exception 'Only active trip members can edit this trip.';
  end if;
  if v_trip.status = 'completed' then
    raise exception 'Reopen the trip before making changes.';
  end if;
  return v_trip;
end;
$$;
revoke all on function public.lock_editable_trip(uuid) from public, anon, authenticated;

create or replace function public.save_trip_route(
  p_trip_id uuid, p_version integer, p_stops jsonb, p_legs jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_trip public.trips;
  v_count integer := jsonb_array_length(p_stops);
  v_ids uuid[] := array[]::uuid[];
  v_stop jsonb;
  v_id uuid;
  v_index integer;
begin
  v_trip := public.lock_editable_trip(p_trip_id);
  if v_trip.route_version is distinct from p_version then
    raise exception 'The route changed. Review the latest itinerary and try again.';
  end if;
  if v_count is null or v_count < 2 or jsonb_array_length(p_legs) is distinct from v_count - 1 then
    raise exception 'A route needs at least two stops and one leg between each pair.';
  end if;

  delete from public.transport_segments where trip_id = p_trip_id;
  for v_index in 0..v_count-1 loop
    v_stop := p_stops -> v_index;
    v_id := (v_stop->>'id')::uuid;
    if v_id is null or v_id = any(v_ids) or coalesce(trim(v_stop->>'name'), '') = ''
      or (v_stop->>'departure_at')::timestamptz < (v_stop->>'arrival_at')::timestamptz then
      raise exception 'Invalid stop or stop dates.';
    end if;
    v_ids := array_append(v_ids, v_id);
    insert into public.trip_stops (
      id, trip_id, order_index, name, region, arrival_at, departure_at,
      duration_label, notes, lat, lng, is_origin, is_destination
    ) values (
      v_id, p_trip_id, v_index, trim(v_stop->>'name'), coalesce(v_stop->>'region', ''),
      (v_stop->>'arrival_at')::timestamptz, (v_stop->>'departure_at')::timestamptz,
      coalesce(v_stop->>'duration_label', ''), coalesce(v_stop->>'notes', ''),
      coalesce((v_stop->>'lat')::double precision, 0), coalesce((v_stop->>'lng')::double precision, 0),
      v_index = 0, v_index = v_count - 1
    ) on conflict (id) do update set
      order_index = excluded.order_index, name = excluded.name, region = excluded.region,
      arrival_at = excluded.arrival_at, departure_at = excluded.departure_at,
      duration_label = excluded.duration_label, notes = excluded.notes,
      lat = excluded.lat, lng = excluded.lng, is_origin = excluded.is_origin,
      is_destination = excluded.is_destination, updated_at = now()
    where trip_stops.trip_id = p_trip_id;
    if not found then raise exception 'Stop belongs to another trip.'; end if;
  end loop;

  delete from public.trip_stops where trip_id = p_trip_id and not (id = any(v_ids));
  insert into public.transport_segments (
    trip_id, from_stop_id, to_stop_id, mode, estimated_duration, distance_label, notes
  )
  select p_trip_id, v_ids[n::integer], v_ids[n::integer + 1], leg->>'mode',
    coalesce(leg->>'estimated_duration', ''), coalesce(leg->>'distance_label', ''), coalesce(leg->>'notes', '')
  from jsonb_array_elements(p_legs) with ordinality as entries(leg, n);
  update public.trips set route_version = route_version + 1, updated_at = now(),
    origin = p_stops->0->>'name', destination = p_stops->(v_count - 1)->>'name'
  where id = p_trip_id;
end;
$$;

create or replace function public.save_trip_expense(
  p_trip_id uuid, p_expense_id uuid, p_version integer, p_expense jsonb, p_participants jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_expense_id;
  v_previous public.expenses;
  v_trip public.trips;
  v_amount bigint := (p_expense->>'amount_minor')::bigint;
  v_date timestamptz := (p_expense->>'occurred_at')::timestamptz;
  v_day date := coalesce((p_expense->>'occurred_on')::date, (v_date at time zone 'UTC')::date);
  v_payer uuid := (p_expense->>'paid_by_member_id')::uuid;
  v_split text := p_expense->>'split_type';
  v_count integer := jsonb_array_length(p_participants);
  v_admin boolean;
  v_member public.trip_members;
  v_part record;
  v_share bigint;
  v_sum numeric := 0;
begin
  v_trip := public.lock_editable_trip(p_trip_id);
  v_admin := public.is_trip_admin(p_trip_id);
  if coalesce(trim(p_expense->>'title'), '') = '' or v_amount is null or
    v_amount not between 1 and 9007199254740991 or v_date is null or v_count is null or v_count < 1 or
    v_split is null or v_split not in ('equal', 'exact') then
    raise exception 'Enter an expense title, amount, date, and participants.';
  end if;
  if abs(v_day - (v_date at time zone 'UTC')::date) > 1 then
    raise exception 'The receipt date does not match its time.';
  end if;
  if not exists (select 1 from public.trip_members where trip_id = p_trip_id and id = v_payer) then
    raise exception 'Choose a payer from this trip.';
  end if;
  if (select coalesce(sum(amount_minor), 0) from public.expenses
      where trip_id = p_trip_id and id is distinct from v_id) + v_amount > 9007199254740991 then
    raise exception 'The trip total exceeds the supported amount.';
  end if;

  if p_version is not null then
    select * into v_previous from public.expenses where id = v_id and trip_id = p_trip_id;
    if not found or v_previous.version is distinct from p_version then
      raise exception 'This receipt changed or was deleted. Reopen it and try again.';
    end if;
  else
    v_id := coalesce(v_id, gen_random_uuid());
    select * into v_previous from public.expenses where id = v_id;
    if found then
      if v_previous.trip_id = p_trip_id and v_previous.created_by = auth.uid() then return; end if;
      raise exception 'This receipt identifier is already in use.';
    end if;
  end if;

  insert into public.expenses (
    id, trip_id, title, amount_minor, category, occurred_at, occurred_on, day_number,
    paid_by_member_id, split_type, is_fixed_cost, notes, created_by
  ) values (
    v_id, p_trip_id, trim(p_expense->>'title'), v_amount, p_expense->>'category', v_date, v_day,
    greatest(1, v_day - v_trip.start_date + 1), v_payer, v_split,
    coalesce((p_expense->>'is_fixed_cost')::boolean, false), coalesce(p_expense->>'notes', ''), auth.uid()
  ) on conflict (id) do update set
    title = excluded.title, amount_minor = excluded.amount_minor, category = excluded.category,
    occurred_at = excluded.occurred_at, occurred_on = excluded.occurred_on, day_number = excluded.day_number,
    paid_by_member_id = excluded.paid_by_member_id, split_type = excluded.split_type,
    is_fixed_cost = excluded.is_fixed_cost, notes = excluded.notes,
    updated_at = now(), version = expenses.version + 1;

  for v_part in
    select entry.*, row_number() over (order by member_id) as position
    from jsonb_to_recordset(p_participants) as entry(member_id uuid, share_minor bigint, is_admin_override boolean)
  loop
    select * into v_member from public.trip_members where id = v_part.member_id and trip_id = p_trip_id;
    if not found then raise exception 'All participants must belong to this trip.'; end if;
    if (coalesce(v_part.is_admin_override, false) and not v_admin) or
      ((v_date < v_member.joined_at or v_date > v_member.left_at or exists (
        select 1 from jsonb_array_elements(v_member.inactive_windows) as periods(period)
        where v_date > (period->>'leftAt')::timestamptz and v_date < (period->>'returnedAt')::timestamptz
      )) and not coalesce(v_part.is_admin_override, false)) then
      -- Preserve an existing historical selection when the expense date is unchanged.
      if v_previous.occurred_at is distinct from v_date or not exists (
        select 1 from public.expense_participants
        where expense_id = v_id and member_id = v_part.member_id
          and is_admin_override = coalesce(v_part.is_admin_override, false)
      ) then
        raise exception 'Only admins can include participants outside their membership dates.';
      end if;
    end if;
  end loop;

  delete from public.expense_participants where expense_id = v_id;
  for v_part in
    select entry.*, row_number() over (order by member_id) as position
    from jsonb_to_recordset(p_participants) as entry(member_id uuid, share_minor bigint, is_admin_override boolean)
  loop
    v_share := case when v_split = 'equal'
      then v_amount / v_count + case when v_part.position <= v_amount % v_count then 1 else 0 end
      else v_part.share_minor end;
    if v_share is null or v_share < 0 or v_share > v_amount then
      raise exception 'Enter a valid amount for each exact share.';
    end if;
    insert into public.expense_participants (expense_id, trip_id, member_id, share_minor, is_admin_override)
    values (v_id, p_trip_id, v_part.member_id, v_share, coalesce(v_part.is_admin_override, false));
    v_sum := v_sum + v_share;
  end loop;
  if v_sum <> v_amount then raise exception 'Exact shares must add up to the expense amount.'; end if;
  update public.trips set updated_at = now() where id = p_trip_id;
end;
$$;

create or replace function public.delete_trip_expense(p_trip_id uuid, p_expense_id uuid, p_version integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_editable_trip(p_trip_id);
  delete from public.expenses where trip_id = p_trip_id and id = p_expense_id and version = p_version;
  if not found then raise exception 'This receipt changed or was already deleted.'; end if;
  update public.trips set updated_at = now() where id = p_trip_id;
end;
$$;

revoke all on function public.save_trip_route(uuid, integer, jsonb, jsonb),
  public.save_trip_expense(uuid, uuid, integer, jsonb, jsonb),
  public.delete_trip_expense(uuid, uuid, integer) from public, anon;
grant execute on function public.save_trip_route(uuid, integer, jsonb, jsonb),
  public.save_trip_expense(uuid, uuid, integer, jsonb, jsonb),
  public.delete_trip_expense(uuid, uuid, integer) to authenticated;

do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['trips', 'trip_members', 'trip_stops', 'transport_segments', 'expenses', 'expense_participants'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end;
$$;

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

  perform 1 from public.trips where id = v_inv.trip_id for update;
  if not found then raise exception 'Trip no longer exists.'; end if;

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
      raise exception 'Ask a Trip Admin to reactivate your membership.';
    end if;
    return jsonb_build_object('trip_id', v_inv.trip_id, 'already_member', true);
  end if;

  insert into public.trip_members (trip_id, user_id, role, status, joined_at)
  values (v_inv.trip_id, v_user_id, 'member', 'active', now());

  update public.trips set updated_at = now() where id = v_inv.trip_id;
  return jsonb_build_object('trip_id', v_inv.trip_id, 'already_member', false);
end;
$$;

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
  perform 1 from public.trips where id = p_trip_id for update;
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

    if v_admin_count = 0 and exists (
      select 1 from public.trip_members where id = p_member_id and trip_id = p_trip_id
        and role = 'admin' and status = 'active'
    ) then
      raise exception 'A trip must retain at least one active Trip Admin.';
    end if;
  end if;

  update public.trip_members
  set role = p_role
  where id = p_member_id and trip_id = p_trip_id;
  if not found then raise exception 'Traveller was not found in this trip.'; end if;
  update public.trips set updated_at = now() where id = p_trip_id;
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
  perform 1 from public.trips where id = p_trip_id for update;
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

    if v_admin_count = 0 and exists (
      select 1 from public.trip_members where id = p_member_id and trip_id = p_trip_id
        and role = 'admin' and status = 'active'
    ) then
      raise exception 'Cannot mark the sole active Trip Admin as left.';
    end if;
  end if;

  update public.trip_members
  set status = p_status,
      inactive_windows = case when p_status = 'active' and left_at is not null then
        inactive_windows || jsonb_build_array(jsonb_build_object('leftAt', left_at, 'returnedAt', now()))
        else inactive_windows end,
      left_at = case when p_status = 'left' then coalesce(left_at, now()) else null end
  where id = p_member_id and trip_id = p_trip_id;
  if not found then raise exception 'Traveller was not found in this trip.'; end if;
  update public.trips set updated_at = now() where id = p_trip_id;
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
  perform 1 from public.trips where id = p_trip_id for update;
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

  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_origin), '') = '' or coalesce(trim(p_destination), '') = '' then
    raise exception 'Enter a trip name, origin, and destination.';
  end if;

  if p_start_date is null or p_end_date is null or p_end_date < p_start_date then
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
  v_code := v_prefix || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 16));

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

revoke execute on function public.create_trip_with_setup(text, text, text, date, date, text),
  public.join_trip_by_code(text), public.admin_update_member_role(uuid, uuid, text),
  public.admin_set_member_status(uuid, uuid, text), public.admin_set_trip_status(uuid, text)
from public, anon;

create or replace function public.admin_save_trip_settings(
  p_trip_id uuid, p_version integer, p_name text, p_start_date date, p_end_date date, p_currency text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_trip public.trips;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not public.is_trip_admin(p_trip_id) then raise exception 'Only a Trip Admin can edit trip settings.'; end if;
  if v_trip.version is distinct from p_version then raise exception 'Trip settings changed. Reopen the form and try again.'; end if;
  if coalesce(trim(p_name), '') = '' or p_start_date is null or p_end_date is null or p_end_date < p_start_date then
    raise exception 'Enter a trip name and valid dates.';
  end if;
  if p_currency is distinct from v_trip.base_currency and exists (select 1 from public.expenses where trip_id = p_trip_id) then
    raise exception 'Currency cannot change once there are receipts.';
  end if;
  update public.trips set name = trim(p_name), start_date = p_start_date, end_date = p_end_date,
    base_currency = p_currency, updated_at = now(), version = version + 1
  where id = p_trip_id;
  if p_start_date is distinct from v_trip.start_date then
    update public.expenses set day_number = greatest(1, occurred_on - p_start_date + 1),
      version = version + 1, updated_at = now() where trip_id = p_trip_id;
  end if;
end;
$$;
revoke execute on function public.admin_save_trip_settings(uuid, integer, text, date, date, text) from public, anon;
grant execute on function public.admin_save_trip_settings(uuid, integer, text, date, date, text) to authenticated;

-- Backfill accounts created before the profile trigger was installed.
insert into public.profiles (id, email, full_name, avatar_initials)
select id, coalesce(email, ''), display_name, upper(left(display_name, 2))
from auth.users cross join lateral (
  select coalesce(nullif(trim(raw_user_meta_data->>'full_name'), ''), nullif(split_part(email, '@', 1), ''), 'Traveller') as display_name
) as names
on conflict (id) do nothing;

revoke insert, update, delete on public.profiles from public, anon, authenticated;
create or replace function public.update_my_trip_profile(p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := trim(p_name);
  v_parts text[] := regexp_split_to_array(v_name, '\s+');
begin
  if auth.uid() is null then raise exception 'Sign in to update your profile.'; end if;
  if v_name is null or length(v_name) not between 1 and 100 then
    raise exception 'Use a name between 1 and 100 characters.';
  end if;
  update public.profiles set full_name = v_name,
    avatar_initials = upper(left(v_parts[1], 1) || coalesce(left(v_parts[2], 1), '')),
    updated_at = now() where id = auth.uid();
  if not found then raise exception 'Your profile is unavailable.'; end if;
  update public.trips set updated_at = now()
  where id in (select trip_id from public.trip_members where user_id = auth.uid());
end;
$$;
revoke execute on function public.update_my_trip_profile(text) from public, anon;
grant execute on function public.update_my_trip_profile(text) to authenticated;

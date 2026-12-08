begin;

alter table public.trips add column owner_id uuid references auth.users(id) on delete restrict,
  add column description text not null default '' check (length(description) <= 2000),
  add column archived_at timestamptz,
  add constraint archived_trip_completed check (archived_at is null or status = 'completed');
update public.trips set owner_id = created_by;
alter table public.trips alter column owner_id set not null;
alter table public.trip_members add column departed_at timestamptz;

-- Trip creation continues to record the original creator after ownership transfers.
create function public.set_initial_trip_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.owner_id := coalesce(new.owner_id, new.created_by);
  return new;
end;
$$;
create trigger initial_trip_owner before insert on public.trips
for each row execute function public.set_initial_trip_owner();

-- A single parent delete can remove the full graph, including paid receipts.
alter table public.expenses drop constraint expenses_paid_by_member_id_fkey,
  add constraint expenses_paid_by_member_id_fkey foreign key (paid_by_member_id)
    references public.trip_members(id) deferrable initially deferred;

alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_invitations enable row level security;
alter table public.trip_stops enable row level security;
alter table public.transport_segments enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_participants enable row level security;
alter table public.settlement_payments enable row level security;
alter table public.expense_uploads enable row level security;

-- Browser clients only read these tables. All application writes go through checked RPCs.
revoke all on public.profiles, public.trips, public.trip_members, public.trip_invitations,
  public.trip_stops, public.transport_segments, public.expenses, public.expense_participants,
  public.settlement_payments, public.expense_uploads from public, anon, authenticated;
grant select on public.profiles, public.trips, public.trip_members, public.trip_invitations,
  public.trip_stops, public.transport_segments, public.expenses, public.expense_participants,
  public.settlement_payments to authenticated;

create or replace function public.is_trip_member(p_trip_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members
    where trip_id = p_trip_id and user_id = auth.uid() and departed_at is null);
$$;

create or replace function public.shares_trip_with(p_other_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_other_user_id = auth.uid() or exists (
    select 1 from public.trip_members viewer
    join public.trip_members traveller on traveller.trip_id = viewer.trip_id
    where viewer.user_id = auth.uid() and viewer.departed_at is null and traveller.user_id = p_other_user_id
  );
$$;

create or replace function public.lock_editable_trip(p_trip_id uuid)
returns public.trips language plpgsql security definer set search_path = '' as $$
declare
  v_trip public.trips;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found or not exists (select 1 from public.trip_members
    where trip_id = p_trip_id and user_id = auth.uid() and status = 'active' and departed_at is null) then
    raise exception 'Only active trip members can edit this trip.';
  end if;
  if v_trip.archived_at is not null then raise exception 'Restore this archived trip before making changes.'; end if;
  if v_trip.status = 'completed' then raise exception 'Reopen the trip before making changes.'; end if;
  return v_trip;
end;
$$;

-- Guard existing membership, invitation, and payment RPCs too. Cascaded deletes do not change archived records in place.
create function public.guard_trip_management_write() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_trip public.trips;
begin
  select * into v_trip from public.trips where id = new.trip_id;
  if v_trip.archived_at is not null then raise exception 'Restore this archived trip before making changes.'; end if;
  if tg_table_name = 'trip_members' and tg_op = 'UPDATE' then
    if new.user_id = v_trip.owner_id and (new.role <> 'admin' or new.status <> 'active') then
      raise exception 'Transfer ownership before changing the owner''s role or participation.';
    end if;
    if new.status = 'active' then new.departed_at := null; end if;
  elsif tg_table_name = 'settlement_payments' then
    if not public.is_trip_member(new.trip_id) then raise exception 'Only current trip members can record payments.'; end if;
  end if;
  return new;
end;
$$;
create trigger guard_trip_members before insert or update on public.trip_members
for each row execute function public.guard_trip_management_write();
create trigger guard_trip_payments before insert on public.settlement_payments
for each row execute function public.guard_trip_management_write();

create function public.guard_archived_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.archived_at is not null and new.archived_at is not null then
    raise exception 'Restore this archived trip before changing its status.';
  end if;
  if (new.origin is distinct from old.origin or new.destination is distinct from old.destination)
    and old.owner_id is distinct from auth.uid() then
    raise exception 'Only the trip owner can change the origin or destination.';
  end if;
  return new;
end;
$$;
create trigger guard_archived_status before update of status, origin, destination on public.trips
for each row execute function public.guard_archived_status();

-- The old settings RPC allowed any admin to update trip details.
revoke execute on function public.admin_save_trip_settings(uuid, integer, text, date, date, text)
from public, anon, authenticated;

create function public.lock_owned_trip(p_trip_id uuid, p_version integer)
returns public.trips language plpgsql security definer set search_path = '' as $$
declare v_trip public.trips;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found or v_trip.owner_id is distinct from auth.uid() then
    raise exception 'Only the trip owner can make this change.';
  end if;
  if v_trip.version is distinct from p_version then
    raise exception 'Trip settings changed. Review the latest details and try again.';
  end if;
  return v_trip;
end;
$$;

create function public.owner_edit_trip(p_trip_id uuid, p_version integer, p_route_version integer, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_trip public.trips;
  v_name text := trim(p_details->>'name');
  v_origin text := trim(p_details->>'origin');
  v_destination text := trim(p_details->>'destination');
  v_description text := coalesce(trim(p_details->>'description'), '');
  v_start date := (p_details->>'startDate')::date;
  v_end date := (p_details->>'endDate')::date;
  v_currency text := p_details->>'baseCurrency';
  v_route_changed boolean;
begin
  v_trip := public.lock_owned_trip(p_trip_id, p_version);
  if v_trip.archived_at is not null then raise exception 'Restore the trip before editing its details.'; end if;
  if v_trip.route_version is distinct from p_route_version then raise exception 'The route changed. Reopen Trip Settings and try again.'; end if;
  if coalesce(length(v_name), 0) not between 1 and 120 or coalesce(length(v_origin), 0) not between 1 and 120
    or coalesce(length(v_destination), 0) not between 1 and 120 or length(v_description) > 2000
    or v_start is null or v_end is null or v_end < v_start
    or v_currency is null or v_currency not in ('INR','USD','EUR','GBP') then
    raise exception 'Enter valid trip details and dates.';
  end if;
  if v_currency <> v_trip.base_currency and (
    exists (select 1 from public.expenses where trip_id = p_trip_id)
    or exists (select 1 from public.settlement_payments where trip_id = p_trip_id)
  ) then raise exception 'Currency cannot change after receipts or payments are recorded.'; end if;
  v_route_changed := v_origin is distinct from v_trip.origin or v_destination is distinct from v_trip.destination;
  update public.trips set name = v_name, origin = v_origin, destination = v_destination,
    description = v_description, start_date = v_start, end_date = v_end, base_currency = v_currency,
    route_version = route_version + v_route_changed::integer, version = version + 1, updated_at = now()
  where id = p_trip_id;
  if v_route_changed then
    update public.trip_stops set name = case when is_origin then v_origin else v_destination end,
      lat = 0, lng = 0, updated_at = now()
    where trip_id = p_trip_id and ((is_origin and v_origin is distinct from v_trip.origin)
      or (is_destination and v_destination is distinct from v_trip.destination));
  end if;
  if v_start is distinct from v_trip.start_date then
    update public.expenses set day_number = greatest(1, occurred_on - v_start + 1),
      version = version + 1, updated_at = now() where trip_id = p_trip_id;
  end if;
end;
$$;

create function public.owner_set_trip_archived(p_trip_id uuid, p_version integer, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_trip public.trips;
begin
  v_trip := public.lock_owned_trip(p_trip_id, p_version);
  if v_trip.status <> 'completed' then raise exception 'Complete the trip before archiving it.'; end if;
  update public.trips set archived_at = case when p_archived then coalesce(archived_at, now()) end,
    version = version + 1, updated_at = now() where id = p_trip_id;
end;
$$;

create function public.owner_transfer_trip(p_trip_id uuid, p_version integer, p_member_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_trip public.trips; v_owner uuid;
begin
  v_trip := public.lock_owned_trip(p_trip_id, p_version);
  if v_trip.archived_at is not null then raise exception 'Restore the trip before transferring ownership.'; end if;
  update public.trip_members set role = 'admin'
  where id = p_member_id and trip_id = p_trip_id and user_id <> v_trip.owner_id
    and status = 'active' and departed_at is null returning user_id into v_owner;
  if not found then raise exception 'Select another active traveller.'; end if;
  update public.trips set owner_id = v_owner, version = version + 1, updated_at = now() where id = p_trip_id;
end;
$$;

create function public.member_leave_trip(p_trip_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_trip public.trips; v_member uuid; v_balance numeric;
begin
  select * into v_trip from public.trips where id = p_trip_id for update;
  select id into v_member from public.trip_members where trip_id = p_trip_id
    and user_id = auth.uid() and departed_at is null;
  if not found then raise exception 'You are not a current member of this trip.'; end if;
  if v_trip.owner_id = auth.uid() then raise exception 'Transfer ownership before leaving the trip.'; end if;
  if v_trip.archived_at is not null then raise exception 'The owner must restore this trip before you can leave.'; end if;
  select coalesce(sum(amount), 0) into v_balance from (
    select amount_minor as amount from public.expenses where trip_id = p_trip_id and paid_by_member_id = v_member
    union all select -share_minor from public.expense_participants where trip_id = p_trip_id and member_id = v_member
    union all select amount_minor from public.settlement_payments where trip_id = p_trip_id and from_member_id = v_member
    union all select -amount_minor from public.settlement_payments where trip_id = p_trip_id and to_member_id = v_member
  ) balances;
  if v_balance <> 0 then raise exception 'Settle your outstanding balance before leaving.'; end if;
  update public.trip_members set status = 'left', left_at = coalesce(left_at, now()), departed_at = now()
  where id = v_member;
  update public.trips set updated_at = now() where id = p_trip_id;
end;
$$;

create function public.owner_delete_trip(p_trip_id uuid, p_version integer, p_ledger_revision bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_trip public.trips;
begin
  v_trip := public.lock_owned_trip(p_trip_id, p_version);
  if v_trip.ledger_revision is distinct from p_ledger_revision then
    raise exception 'Balances changed. Review the updated ledger before deleting the trip.';
  end if;
  delete from public.trips where id = p_trip_id;
end;
$$;

revoke all on function public.lock_owned_trip(uuid, integer), public.set_initial_trip_owner(),
  public.guard_trip_management_write(), public.guard_archived_status() from public, anon, authenticated;
revoke all on function public.owner_edit_trip(uuid, integer, integer, jsonb), public.owner_set_trip_archived(uuid, integer, boolean),
  public.owner_transfer_trip(uuid, integer, uuid), public.member_leave_trip(uuid), public.owner_delete_trip(uuid, integer, bigint)
from public, anon;
grant execute on function public.owner_edit_trip(uuid, integer, integer, jsonb), public.owner_set_trip_archived(uuid, integer, boolean),
  public.owner_transfer_trip(uuid, integer, uuid), public.member_leave_trip(uuid), public.owner_delete_trip(uuid, integer, bigint)
to authenticated;

-- A traveller who left at zero must not acquire an inaccessible debt through a later ledger edit.
create index trip_members_departed_idx on public.trip_members(trip_id) where departed_at is not null;

create function public.guard_departed_balances() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.ledger_revision is distinct from old.ledger_revision
    and exists (select 1 from public.trip_members where trip_id = new.id and departed_at is not null)
    and exists (
      with entries as (
        select paid_by_member_id as member_id, amount_minor as amount from public.expenses where trip_id = new.id
        union all select member_id, -share_minor from public.expense_participants where trip_id = new.id
        union all select from_member_id, amount_minor from public.settlement_payments where trip_id = new.id
        union all select to_member_id, -amount_minor from public.settlement_payments where trip_id = new.id
      )
      select 1 from entries join public.trip_members traveller on traveller.id = entries.member_id
      where traveller.departed_at is not null
      group by entries.member_id having sum(entries.amount) <> 0
    ) then
    raise exception 'This change would reopen a balance for a traveller who left the trip.';
  end if;
  return new;
end;
$$;
create trigger guard_departed_balances before update of ledger_revision on public.trips
for each row execute function public.guard_departed_balances();
revoke all on function public.guard_departed_balances() from public, anon, authenticated;

commit;

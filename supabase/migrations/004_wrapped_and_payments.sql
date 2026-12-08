
alter table public.expenses drop constraint expenses_split_type_check;
alter table public.expenses add constraint expenses_split_type_check check (split_type in ('equal', 'exact', 'percentage'));
alter table public.expense_participants add column percentage_basis_points integer
  check (percentage_basis_points between 0 and 10000);
alter table public.trips add column ledger_revision bigint not null default 0;

create table public.expense_uploads (
  id uuid primary key,
  trip_id uuid not null references public.trips(id) on delete cascade,
  created_by uuid not null references auth.users(id)
);
alter table public.expense_uploads enable row level security;
revoke all on public.expense_uploads from public, anon, authenticated;
insert into public.expense_uploads select id, trip_id, created_by from public.expenses;

create table public.settlement_payments (
  id uuid primary key,
  trip_id uuid not null references public.trips(id) on delete cascade,
  from_member_id uuid not null references public.trip_members(id),
  to_member_id uuid not null references public.trip_members(id),
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  paid_at timestamptz not null default now(),
  recorded_by uuid not null references auth.users(id),
  check (from_member_id <> to_member_id)
);
create index settlement_payments_trip_idx on public.settlement_payments(trip_id, paid_at);
alter table public.settlement_payments enable row level security;
revoke all on public.settlement_payments from public, anon, authenticated;
grant select on public.settlement_payments to authenticated;
create policy settlement_read on public.settlement_payments for select to authenticated
  using (public.is_trip_member(trip_id));

create function public.record_trip_payment(
  p_trip_id uuid, p_id uuid, p_revision bigint, p_from uuid, p_to uuid, p_amount bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare
  revision bigint;
  from_net numeric;
  to_net numeric;
  existing public.settlement_payments;
begin
  select ledger_revision into revision from public.trips where id = p_trip_id for update;
  if not found or not exists (
    select 1 from public.trip_members
    where trip_id = p_trip_id and user_id = auth.uid()
      and (id = p_from or (role = 'admin' and status = 'active'))
  ) then raise exception 'Only the payer or an active Trip Admin can record this payment.'; end if;
  select * into existing from public.settlement_payments where id = p_id;
  if found then
    if existing.trip_id = p_trip_id and existing.recorded_by = auth.uid() and
       existing.from_member_id = p_from and existing.to_member_id = p_to and existing.amount_minor = p_amount then return; end if;
    raise exception 'Payment identifier is already in use.';
  end if;
  if revision is distinct from p_revision then raise exception 'Balances changed. Review the latest settlement instructions.'; end if;
  with entries as (
    select paid_by_member_id as member_id, amount_minor as amount from public.expenses where trip_id = p_trip_id
    union all select member_id, -share_minor from public.expense_participants where trip_id = p_trip_id
    union all select from_member_id, amount_minor from public.settlement_payments where trip_id = p_trip_id
    union all select to_member_id, -amount_minor from public.settlement_payments where trip_id = p_trip_id
  )
  select coalesce(sum(amount) filter (where member_id = p_from), 0),
         coalesce(sum(amount) filter (where member_id = p_to), 0)
  into from_net, to_net from entries;
  if p_amount is null or p_amount < 1 or p_amount > least(-from_net, to_net) or p_from = p_to then
    raise exception 'This amount exceeds the outstanding debt.';
  end if;
  if p_amount + (select coalesce(sum(amount_minor), 0) from public.expenses where trip_id = p_trip_id)
    + (select coalesce(sum(amount_minor), 0) from public.settlement_payments where trip_id = p_trip_id) > 9007199254740991 then
    raise exception 'The trip ledger exceeds the supported amount.';
  end if;
  insert into public.settlement_payments (id, trip_id, from_member_id, to_member_id, amount_minor, recorded_by)
    values (p_id, p_trip_id, p_from, p_to, p_amount, auth.uid());
  update public.trips set ledger_revision = ledger_revision + 1, updated_at = now() where id = p_trip_id;
end;
$$;
revoke execute on function public.record_trip_payment(uuid, uuid, bigint, uuid, uuid, bigint) from public, anon;
grant execute on function public.record_trip_payment(uuid, uuid, bigint, uuid, uuid, bigint) to authenticated;

create or replace function public.save_trip_expense(
  p_trip_id uuid, p_expense_id uuid, p_version integer, p_expense jsonb, p_participants jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_expense_id;
  v_previous public.expenses;
  v_upload public.expense_uploads;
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
  if p_expense ? 'expected_user_id' and (p_expense->>'expected_user_id')::uuid is distinct from auth.uid() then
    raise exception 'Sign in as the owner of this pending receipt.';
  end if;
  if p_version is null and v_id is not null then
    select * into v_upload from public.expense_uploads where id = v_id;
    if found and v_upload.trip_id = p_trip_id and v_upload.created_by = auth.uid() then return; end if;
  end if;
  v_trip := public.lock_editable_trip(p_trip_id);
  v_admin := public.is_trip_admin(p_trip_id);
  if coalesce(trim(p_expense->>'title'), '') = '' or v_amount is null or
    v_amount not between 1 and 9007199254740991 or v_date is null or v_count is null or v_count < 1 or
    v_split is null or v_split not in ('equal', 'exact', 'percentage') then
    raise exception 'Enter an expense title, amount, date, and participants.';
  end if;
  if abs(v_day - (v_date at time zone 'UTC')::date) > 1 then
    raise exception 'The receipt date does not match its time.';
  end if;
  if not exists (select 1 from public.trip_members where trip_id = p_trip_id and id = v_payer) then
    raise exception 'Choose a payer from this trip.';
  end if;
  if (select coalesce(sum(amount_minor), 0) from public.expenses
      where trip_id = p_trip_id and id is distinct from v_id) + v_amount
      + (select coalesce(sum(amount_minor), 0) from public.settlement_payments where trip_id = p_trip_id) > 9007199254740991 then
    raise exception 'The trip total exceeds the supported amount.';
  end if;

  if p_version is not null then
    select * into v_previous from public.expenses where id = v_id and trip_id = p_trip_id;
    if not found or v_previous.version is distinct from p_version then
      raise exception 'This receipt changed or was deleted. Reopen it and try again.';
    end if;
  else
    v_id := coalesce(v_id, gen_random_uuid());
    insert into public.expense_uploads values (v_id, p_trip_id, auth.uid()) on conflict do nothing;
    if not found then
      select * into v_upload from public.expense_uploads where id = v_id;
      if v_upload.trip_id = p_trip_id and v_upload.created_by = auth.uid() then return; end if;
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

  if v_split = 'percentage' and (
    select coalesce(sum(percentage_basis_points), 0) <> 10000
      or bool_or(percentage_basis_points is null or percentage_basis_points not between 0 and 10000)
    from jsonb_to_recordset(p_participants) as entry(percentage_basis_points integer)
  ) then raise exception 'Participant percentages must add up to 100%%.'; end if;

  delete from public.expense_participants where expense_id = v_id;
  for v_part in
    with weighted as (
      select entry.*, floor(v_amount::numeric * percentage_basis_points / 10000) as base_share,
        mod(v_amount::numeric * percentage_basis_points, 10000) as fraction
      from jsonb_to_recordset(p_participants) as entry(
        member_id uuid, share_minor bigint, is_admin_override boolean, percentage_basis_points integer
      )
    )
    select *, row_number() over (order by member_id) as position,
      row_number() over (order by fraction desc, member_id) as remainder_rank,
      sum(base_share) over () as total_base
    from weighted
  loop
    v_share := case when v_split = 'equal'
      then v_amount / v_count + case when v_part.position <= v_amount % v_count then 1 else 0 end
      when v_split = 'percentage' then v_part.base_share +
        case when v_part.remainder_rank <= v_amount - v_part.total_base then 1 else 0 end
      else v_part.share_minor end;
    if v_share is null or v_share < 0 or v_share > v_amount then
      raise exception 'Enter a valid amount for each exact share.';
    end if;
    insert into public.expense_participants (expense_id, trip_id, member_id, share_minor, is_admin_override, percentage_basis_points)
    values (v_id, p_trip_id, v_part.member_id, v_share, coalesce(v_part.is_admin_override, false),
      case when v_split = 'percentage' then v_part.percentage_basis_points end);
    v_sum := v_sum + v_share;
  end loop;
  if v_sum <> v_amount then raise exception 'Exact shares must add up to the expense amount.'; end if;
  update public.trips set ledger_revision = ledger_revision + 1, updated_at = now() where id = p_trip_id;
end;
$$;

create or replace function public.delete_trip_expense(p_trip_id uuid, p_expense_id uuid, p_version integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_editable_trip(p_trip_id);
  delete from public.expenses where trip_id = p_trip_id and id = p_expense_id and version = p_version;
  if not found then raise exception 'This receipt changed or was already deleted.'; end if;
  update public.trips set ledger_revision = ledger_revision + 1, updated_at = now() where id = p_trip_id;
end;
$$;

begin;

create function pg_temp.expect_rejection(command text, expected_message text)
returns void language plpgsql as $$
begin
  begin
    execute command;
  exception when others then
    if strpos(sqlerrm, expected_message) > 0 then return; end if;
    raise;
  end;
  raise exception 'Expected rejection with message: %', expected_message;
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'traveller@example.test'),
  ('00000000-0000-0000-0000-000000000003', 'outsider@example.test');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
set local role authenticated;
select set_config('test.trip', public.create_trip_with_setup(
  'Rajasthan', 'Delhi', 'Jaipur', date '2026-01-01', date '2026-01-03', 'INR'
)::text, true);

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select pg_temp.expect_rejection(
  format('select public.join_trip_by_code(%L)', current_setting('test.trip')::jsonb->>'invite_code'),
  'permission denied'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
do $$
declare trip_id uuid := (current_setting('test.trip')::jsonb->>'trip_id')::uuid;
begin
  assert not exists (select from public.trips where id = trip_id), 'Trips must enforce membership reads';
  assert not exists (select from public.expenses), 'Ledger rows must enforce membership reads';
  assert not exists (select from public.trip_invitations), 'Invitation reads must enforce membership';
  perform pg_temp.expect_rejection('update public.trips set name = ''unauthorized''', 'permission denied');
  perform pg_temp.expect_rejection(format('select public.admin_set_trip_status(%L, ''completed'')', trip_id),
    'Only an active Trip Admin');
  perform pg_temp.expect_rejection(format('select public.owner_set_trip_archived(%L, 1, true)', trip_id),
    'Only the trip owner');
  perform pg_temp.expect_rejection(format('select public.save_trip_route(%L, 1, ''[]'', ''[]'')', trip_id),
    'Only active trip members');
  perform pg_temp.expect_rejection(format(
    'select public.record_trip_payment(%L, gen_random_uuid(), 0, gen_random_uuid(), gen_random_uuid(), 1)', trip_id
  ), 'Only the payer');
end;
$$;

select set_config('test.outsider_trip', public.create_trip_with_setup(
  'Another trip', 'Pune', 'Mumbai', date '2026-02-01', date '2026-02-03', 'INR'
)::text, true);
do $$ begin
  assert (select count(*) from public.trips) = 1, 'Membership in another trip must not grant cross-trip access';
  assert exists (select from public.trips where id = (current_setting('test.outsider_trip')::jsonb->>'trip_id')::uuid),
    'A member must still see their own trip';
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select public.join_trip_by_code(lower(current_setting('test.trip')::jsonb->>'invite_code'));
select set_config('test.member_id', id::text, true) from public.trip_members where user_id = auth.uid();

do $$
declare
  trip_id uuid := (current_setting('test.trip')::jsonb->>'trip_id')::uuid;
  member_id uuid := current_setting('test.member_id')::uuid;
  owner_id uuid;
  receipt_id uuid := gen_random_uuid();
  draft jsonb;
  participants jsonb;
begin
  select id into owner_id from public.trip_members where role = 'admin';
  draft := jsonb_build_object(
    'title', 'Cab', 'amount_minor', 101, 'category', 'transport',
    'occurred_at', clock_timestamp(), 'paid_by_member_id', owner_id, 'split_type', 'percentage'
  );
  participants := jsonb_build_array(
    jsonb_build_object('member_id', owner_id, 'percentage_basis_points', 5000),
    jsonb_build_object('member_id', member_id, 'percentage_basis_points', 5000)
  );
  perform pg_temp.expect_rejection(format('select public.save_trip_expense(%L, %L, null, %L, %L)',
    trip_id, receipt_id, draft || jsonb_build_object('expected_user_id', '00000000-0000-0000-0000-000000000003'),
    participants), 'Sign in as the owner of this pending receipt');
  perform public.save_trip_expense(trip_id, receipt_id, null, draft, participants);
  perform public.save_trip_expense(trip_id, receipt_id, null, draft, participants);
  assert (select count(*) from public.expenses where id = receipt_id) = 1, 'Retry must remain idempotent';
  assert (select sum(share_minor) from public.expense_participants where expense_id = receipt_id) = 101,
    'Percentage rounding must conserve minor units';
  perform pg_temp.expect_rejection(format('select public.delete_trip_expense(%L, %L, 50)', trip_id, receipt_id),
    'receipt changed');
  perform public.delete_trip_expense(trip_id, receipt_id, 1);
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.admin_set_member_status(
  (current_setting('test.trip')::jsonb->>'trip_id')::uuid, current_setting('test.member_id')::uuid, 'left'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select pg_temp.expect_rejection(
  format('select public.join_trip_by_code(%L)', current_setting('test.trip')::jsonb->>'invite_code'),
  'Ask a Trip Admin'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.admin_set_member_status(
  (current_setting('test.trip')::jsonb->>'trip_id')::uuid, current_setting('test.member_id')::uuid, 'active'
);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select public.member_leave_trip((current_setting('test.trip')::jsonb->>'trip_id')::uuid);
do $$ begin
  assert not exists (select from public.trips), 'A voluntary departure must lose access until they rejoin';
end $$;
select public.join_trip_by_code(current_setting('test.trip')::jsonb->>'invite_code');
do $$ begin
  assert (select jsonb_array_length(inactive_windows) from public.trip_members where user_id = auth.uid()) = 2,
    'Rejoining must retain both inactive windows';
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select public.admin_set_trip_status((current_setting('test.trip')::jsonb->>'trip_id')::uuid, 'completed');
select public.owner_set_trip_archived(id, version, true) from public.trips;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
select pg_temp.expect_rejection(
  format('select public.join_trip_by_code(%L)', current_setting('test.trip')::jsonb->>'invite_code'),
  'before you can join'
);

rollback;

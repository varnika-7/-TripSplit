begin;

-- An invitation permits joining, but only an admin can reactivate a traveller
-- they marked inactive. Voluntary departures can rejoin with a valid invite.
create or replace function public.join_trip_by_code(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_trip public.trips;
  v_member public.trip_members;
  v_email text;
  v_name text;
  v_returned_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Please sign in before joining a trip.';
  end if;

  select trip.* into v_trip
  from public.trip_invitations invitation
  join public.trips trip on trip.id = invitation.trip_id
  where invitation.code = upper(trim(p_code))
    and invitation.is_active
    and (invitation.expires_at is null or invitation.expires_at > now())
  for update of trip;
  if not found then raise exception 'Invalid or expired trip invitation code.'; end if;

  select * into v_member from public.trip_members
    where trip_id = v_trip.id and user_id = v_user_id;
  if found then
    if v_member.status = 'left' then
      if v_member.departed_at is null then
        raise exception 'Ask a Trip Admin to reactivate your participation.';
      end if;
      if v_trip.archived_at is not null then
        raise exception 'The owner must restore this trip before you can rejoin.';
      end if;
      v_returned_at := clock_timestamp();
      update public.trip_members
        set status = 'active', left_at = null,
          inactive_windows = inactive_windows || jsonb_build_array(
            jsonb_build_object('leftAt', v_member.left_at, 'returnedAt', v_returned_at)
          )
        where id = v_member.id;
      update public.trips set updated_at = v_returned_at where id = v_trip.id;
    end if;
    return jsonb_build_object('trip_id', v_trip.id, 'already_member', true);
  end if;

  if v_trip.archived_at is not null then
    raise exception 'The owner must restore this trip before you can join.';
  end if;

  select coalesce(email, ''),
    coalesce(nullif(trim(raw_user_meta_data->>'full_name'), ''), nullif(split_part(email, '@', 1), ''), 'Traveller')
  into v_email, v_name from auth.users where id = v_user_id;
  insert into public.profiles (id, full_name, email, avatar_initials)
  values (v_user_id, v_name, v_email, upper(left(v_name, 2))) on conflict (id) do nothing;

  insert into public.trip_members (trip_id, user_id, role, status, joined_at)
  values (v_trip.id, v_user_id, 'member', 'active', clock_timestamp());

  return jsonb_build_object('trip_id', v_trip.id, 'already_member', false);
end;
$$;

revoke all on function public.join_trip_by_code(text) from public, anon;
grant execute on function public.join_trip_by_code(text) to authenticated;

-- A client cannot enroll new readers by writing tables directly. These helpers
-- remain available to authenticated RLS policies with a fixed lookup path.
alter function public.is_trip_admin(uuid) set search_path = '';
revoke execute on function public.is_trip_member(uuid), public.is_trip_admin(uuid),
  public.shares_trip_with(uuid) from public, anon;
grant execute on function public.is_trip_member(uuid), public.is_trip_admin(uuid),
  public.shares_trip_with(uuid) to authenticated;

-- Migration 002 used short invite codes. Replace them if a trip predates 003.
update public.trip_invitations
  set code = split_part(code, '-', 1) || '-' || upper(replace(gen_random_uuid()::text, '-', ''))
  where code ~ '^[A-Z]+-[A-F0-9]{4}$' and is_active;

commit;

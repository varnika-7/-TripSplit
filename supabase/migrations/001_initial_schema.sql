-- ============================================================================
-- TripSplit Phase 2 Migration 001: Core Relational Schema
-- Uses integer minor currency units (BIGINT) for all monetary amounts.
-- Execute in Supabase SQL Editor BEFORE 002_rls_and_rpcs.sql.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. User Profiles (synced automatically from auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Traveller',
  email text not null default '',
  avatar_initials text not null default 'TR',
  accent_color text not null default '#343F2E',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Trips
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  origin text not null,
  destination text not null,
  start_date date not null,
  end_date date not null,
  base_currency text not null default 'INR'
    check (base_currency in ('INR', 'USD', 'EUR', 'GBP')),
  status text not null default 'upcoming'
    check (status in ('upcoming', 'ongoing', 'completed')),
  created_by uuid not null references auth.users(id) on delete restrict,
  version integer not null default 1,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Trip Members (roles + temporal join/exit windows)
create table if not exists public.trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member'
    check (role in ('admin', 'member')),
  status text not null default 'active'
    check (status in ('active', 'left')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  created_at timestamptz not null default now(),
  unique (trip_id, user_id)
);

-- 4. Trip Invitation Codes
create table if not exists public.trip_invitations (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  code text not null unique,
  created_by uuid not null references auth.users(id) on delete restrict,
  is_active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- 5. Trip Stops (ordered itinerary entries)
create table if not exists public.trip_stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  order_index integer not null check (order_index >= 0),
  name text not null,
  region text not null default '',
  arrival_at timestamptz,
  departure_at timestamptz,
  duration_label text not null default '',
  notes text not null default '',
  lat double precision not null default 0,
  lng double precision not null default 0,
  is_origin boolean not null default false,
  is_destination boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Transport Segments (per-leg travel modes between consecutive stops)
create table if not exists public.transport_segments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  from_stop_id uuid not null references public.trip_stops(id) on delete cascade,
  to_stop_id uuid not null references public.trip_stops(id) on delete cascade,
  mode text not null default 'car_cab'
    check (mode in ('car_cab', 'bus', 'train', 'flight', 'bike_two_wheeler', 'walking')),
  estimated_duration text not null default 'TBD',
  distance_label text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trip_id, from_stop_id, to_stop_id)
);

-- 7. Expenses (stored strictly in integer minor currency units)
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null,
  amount_minor bigint not null check (amount_minor > 0),
  category text not null
    check (category in ('stay', 'food', 'transport', 'activities', 'shopping', 'other')),
  occurred_at timestamptz not null,
  day_number integer not null default 1 check (day_number >= 1),
  paid_by_member_id uuid not null references public.trip_members(id) on delete restrict,
  split_type text not null check (split_type in ('equal', 'exact')),
  is_fixed_cost boolean not null default false,
  notes text not null default '',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. Expense Participants & Individual Minor-Unit Shares
create table if not exists public.expense_participants (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  member_id uuid not null references public.trip_members(id) on delete cascade,
  share_minor bigint not null check (share_minor >= 0),
  is_admin_override boolean not null default false,
  created_at timestamptz not null default now(),
  unique (expense_id, member_id)
);

-- Helpful Indexes
create index if not exists idx_trip_members_user on public.trip_members(user_id);
create index if not exists idx_trip_members_trip on public.trip_members(trip_id);
create index if not exists idx_trip_invitations_code on public.trip_invitations(upper(code));
create index if not exists idx_trip_stops_trip_order on public.trip_stops(trip_id, order_index);
create index if not exists idx_expenses_trip_date on public.expenses(trip_id, occurred_at desc);
create index if not exists idx_expense_participants_expense on public.expense_participants(expense_id);

-- Auto-create profile when a user registers via Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_words text[];
  v_initials text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'Traveller'), '@', 1)
  );
  v_words := regexp_split_to_array(trim(v_name), '\s+');
  v_initials := upper(
    coalesce(left(v_words[1], 1), 'T') ||
    coalesce(left(v_words[2], 1), '')
  );

  insert into public.profiles (id, full_name, email, avatar_initials)
  values (new.id, v_name, coalesce(new.email, ''), v_initials)
  on conflict (id) do update
    set full_name = excluded.full_name,
        email = excluded.email,
        avatar_initials = excluded.avatar_initials,
        updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

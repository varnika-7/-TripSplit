-- Minimal Supabase Auth and Realtime equivalents for a fresh CI database.
create role anon;
create role authenticated;
create schema auth;
grant usage on schema auth to authenticated, anon;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb default '{}'
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
create publication supabase_realtime;

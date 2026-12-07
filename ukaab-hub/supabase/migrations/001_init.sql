create extension if not exists pgcrypto;

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  role text not null check (role in ('worker', 'client')),
  name text not null,
  email text,
  phone text not null,
  location text not null,
  task text not null,
  skills text[] not null default '{}',
  rate text not null default '',
  bio text not null default '',
  avatar_color text not null default '#0f766e',
  available boolean not null default true,
  verified boolean not null default false,
  source text not null default 'self_signup' check (source in ('self_signup', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists people_email_unique_idx
  on public.people (lower(email))
  where email is not null;

create index if not exists people_role_verified_idx
  on public.people (role, verified, created_at desc);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null,
  location text not null,
  pay text not null default 'Negotiable',
  description text not null default '',
  client_name text not null default 'UkAaB Hub',
  created_by_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'Open' check (status in ('Open', 'Assigned', 'Completed', 'Closed')),
  created_at timestamptz not null default now()
);

create index if not exists jobs_created_at_idx
  on public.jobs (created_at desc);

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.captcha_challenges (
  id uuid primary key default gen_random_uuid(),
  answer_hash text not null,
  ip_hash text not null,
  used boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists captcha_challenges_expires_idx
  on public.captcha_challenges (expires_at);

create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 1
);

alter table public.people enable row level security;
alter table public.jobs enable row level security;
alter table public.admin_users enable row level security;
alter table public.captcha_challenges enable row level security;
alter table public.rate_limits enable row level security;

revoke all on table public.people from anon, authenticated;
revoke all on table public.jobs from anon, authenticated;
revoke all on table public.admin_users from anon, authenticated;
revoke all on table public.captcha_challenges from anon, authenticated;
revoke all on table public.rate_limits from anon, authenticated;

create or replace function public.check_rate_limit(
  p_key text,
  p_max_requests integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_count integer;
begin
  delete from public.captcha_challenges where expires_at < v_now - interval '1 hour';

  insert into public.rate_limits (key, window_start, count)
  values (p_key, v_now, 1)
  on conflict (key) do update
  set
    count = case
      when public.rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now then 1
      else public.rate_limits.count + 1
    end,
    window_start = case
      when public.rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now then v_now
      else public.rate_limits.window_start
    end
  returning count into v_count;

  return v_count <= p_max_requests;
end;
$$;

create or replace function public.consume_captcha_challenge(
  p_id uuid,
  p_answer_hash text,
  p_min_age_seconds integer default 2
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.captcha_challenges%rowtype;
begin
  select * into v_row
  from public.captcha_challenges
  where id = p_id
  for update;

  if not found then
    return 'missing';
  end if;

  if v_row.used then
    return 'used';
  end if;

  if v_row.expires_at < now() then
    update public.captcha_challenges set used = true where id = p_id;
    return 'expired';
  end if;

  if v_row.created_at + make_interval(secs => p_min_age_seconds) > now() then
    return 'too_fast';
  end if;

  update public.captcha_challenges set used = true where id = p_id;

  if v_row.answer_hash <> p_answer_hash then
    return 'wrong';
  end if;

  return 'ok';
end;
$$;

revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
revoke all on function public.consume_captcha_challenge(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;
grant execute on function public.consume_captcha_challenge(uuid, text, integer) to service_role;

-- 0001: profiles, player progress, stats, streaks, rest tokens.
-- Every table has user_id and RLS (policies are in 0003).

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  time_zone   text not null default 'UTC',
  created_at  timestamptz not null default now()
);

-- One row per user: level and XP inside the level.
create table public.players (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  level       int  not null default 1 check (level between 1 and 100),
  xp          int  not null default 0 check (xp >= 0),
  updated_at  timestamptz not null default now()
);

create table public.stats (
  user_id     uuid not null references auth.users (id) on delete cascade,
  stat        text not null check (stat in ('int', 'str', 'end', 'lng', 'dis')),
  value       int  not null default 10 check (value >= 0),
  primary key (user_id, stat)
);

create table public.streaks (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  current             int  not null default 0 check (current >= 0),
  best                int  not null default 0 check (best >= 0),
  last_complete_day   date,
  forgive_available   boolean not null default true
);

create table public.rest_tokens (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  month_key    text,                      -- 'YYYY-MM'
  tokens_left  int  not null default 0 check (tokens_left >= 0),
  days         date[] not null default '{}'
);

-- New user gets their rows automatically. SECURITY DEFINER with an empty
-- search_path so it cannot be hijacked.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  insert into public.players (user_id) values (new.id);
  insert into public.streaks (user_id) values (new.id);
  insert into public.rest_tokens (user_id) values (new.id);
  insert into public.stats (user_id, stat)
    select new.id, s from unnest(array['int', 'str', 'end', 'lng', 'dis']) as s;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

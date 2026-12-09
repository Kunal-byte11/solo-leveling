-- 0002: daily quests, completions with proof (jsonb), XP history,
-- weekly reviews, and the tables later tasks fill in (gym, clean streak).

create table public.quests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  day         date not null,                       -- local calendar day
  slug        text not null,                       -- dsa, ai, english, run, gym, ...
  title       text not null,
  stat        text not null check (stat in ('int', 'str', 'end', 'lng', 'dis')),
  xp          int  not null check (xp >= 0),
  required    boolean not null default true,       -- core quest vs bonus
  proof_type  text not null,
  params      jsonb not null default '{}',         -- scaled targets, topic, etc.
  created_at  timestamptz not null default now(),
  -- Makes daily generation idempotent: re-opening the app never duplicates.
  unique (user_id, day, slug)
);
create index quests_user_day_idx on public.quests (user_id, day);

create table public.quest_completions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  quest_id      uuid not null references public.quests (id) on delete cascade,
  completed_at  timestamptz not null default now(),
  proof         jsonb not null,                    -- validated by Zod in the app
  -- A quest can be completed only once, so XP is awarded only once.
  unique (quest_id)
);
create index quest_completions_user_idx on public.quest_completions (user_id);

create table public.xp_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  day         date not null,
  amount      int  not null,                        -- negative for penalties
  reason      text not null,                        -- quest, penalty, boss, ...
  quest_id    uuid references public.quests (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index xp_events_user_day_idx on public.xp_events (user_id, day);
create unique index xp_events_one_per_quest
  on public.xp_events (quest_id) where reason = 'quest';

create table public.weekly_reviews (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  week_start  date not null,
  data        jsonb not null default '{}',
  unique (user_id, week_start)
);

-- Filled in by later tasks. Columns stay minimal; shapes live in jsonb.
create table public.routines (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  data        jsonb not null default '{}'
);

create table public.workouts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  day         date not null,
  data        jsonb not null default '{}'
);
create index workouts_user_day_idx on public.workouts (user_id, day);

create table public.clean_streak (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  data        jsonb not null default '{}'           -- why-I-started line, start day
);

create table public.relapse_log (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  occurred_at  timestamptz not null default now(),
  tags         jsonb not null default '{}'          -- short tags only: time, mood, place, trigger
);
create index relapse_log_user_idx on public.relapse_log (user_id, occurred_at);

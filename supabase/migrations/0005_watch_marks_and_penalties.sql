-- 0005: watched marks for the AI playlist, and the bookkeeping Task 5 needs for penalties.
-- Safe to run once on the database from 0001 to 0004. Existing data is not touched.

-- 1. Manual "watched" marks. A mark is a whole video ("<11 char id>") or one chapter ("<id>#<seconds>").
create table public.watch_marks (
  user_id     uuid not null references auth.users (id) on delete cascade,
  mark_key    text not null check (mark_key ~ '^[A-Za-z0-9_-]{11}(#[0-9]{1,6})?$'),
  created_at  timestamptz not null default now(),
  primary key (user_id, mark_key)
);

alter table public.watch_marks enable row level security;
create policy watch_marks_select on public.watch_marks for select to authenticated
  using (user_id = (select auth.uid()));
create policy watch_marks_insert on public.watch_marks for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy watch_marks_update on public.watch_marks for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy watch_marks_delete on public.watch_marks for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.watch_marks from anon;

-- 2. The last day already checked for missed quests. Null means "never checked":
--    the first check starts the clock and charges nothing for the past.
alter table public.players add column last_checked_day date;

-- 3. At most one penalty per user per day, so opening the app twice (or on two devices)
--    can never charge the same day twice.
create unique index xp_events_one_penalty_per_day
  on public.xp_events (user_id, day)
  where reason = 'penalty';

-- 0007: one table for DSA practice: results, the one-skip-per-day rule, and the 7-day redo queue.
--
-- One row is either
--   * a RESULT: you worked on a problem and tapped how it went (result + minutes), or
--   * a SKIP: you moved a problem to the end of its topic (skipped = true, no result, no minutes).
--
-- The rules are enforced here, not only in the app:
--   - a result needs at least 10 minutes (the app's DSA_MIN_MINUTES; a test keeps the two equal),
--   - one result per problem per day, so a double tap cannot log it twice,
--   - one skip per user per day.
-- The redo queue needs no extra table: it is the problems whose latest result is 'solution', 7 days on.
-- Safe to run more than once, on top of 0001 to 0006.

create table if not exists public.dsa_progress (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  problem_id  text not null check (problem_id ~ '^dsa-[0-9]{1,4}$'),   -- the roadmap item id, for example dsa-31
  day         date not null,                                            -- local calendar day
  result      text check (result in ('alone', 'hints', 'solution')),
  minutes     int  check (minutes between 0 and 1440),
  skipped     boolean not null default false,
  created_at  timestamptz not null default now(),
  constraint dsa_progress_shape check (
    (skipped and result is null and minutes is null)
    or (not skipped and result is not null and minutes is not null and minutes >= 10)
  )
);

create unique index if not exists dsa_progress_one_result_per_problem_day
  on public.dsa_progress (user_id, problem_id, day) where not skipped;
create unique index if not exists dsa_progress_one_skip_per_day
  on public.dsa_progress (user_id, day) where skipped;
create index if not exists dsa_progress_user_day_idx
  on public.dsa_progress (user_id, day);

alter table public.dsa_progress enable row level security;

drop policy if exists dsa_progress_select on public.dsa_progress;
drop policy if exists dsa_progress_insert on public.dsa_progress;
drop policy if exists dsa_progress_update on public.dsa_progress;
drop policy if exists dsa_progress_delete on public.dsa_progress;

create policy dsa_progress_select on public.dsa_progress for select to authenticated
  using (user_id = (select auth.uid()));
create policy dsa_progress_insert on public.dsa_progress for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy dsa_progress_update on public.dsa_progress for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy dsa_progress_delete on public.dsa_progress for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.dsa_progress from anon;

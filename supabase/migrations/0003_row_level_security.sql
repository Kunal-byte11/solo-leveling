-- 0003: RLS on every table. A user can only touch rows where user_id = their id.
-- (select auth.uid()) is evaluated once per statement, not once per row.

-- profiles is keyed by id, not user_id.
alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- Rows are created by the trigger in 0001, and removed with the auth user.

do $$
declare
  t text;
begin
  foreach t in array array[
    'players', 'stats', 'streaks', 'rest_tokens', 'quests', 'quest_completions',
    'xp_events', 'weekly_reviews', 'routines', 'workouts', 'clean_streak', 'relapse_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_select', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))',
      t || '_delete', t);
  end loop;
end
$$;

-- Signed-out visitors get nothing, even before RLS is evaluated.
revoke all on all tables in schema public from anon;

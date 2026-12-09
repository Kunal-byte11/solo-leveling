-- 0006: store how a quest's XP was worked out, at the moment it was awarded.
-- For a workout this is {"prs": <records set>, "volume": <extra-set XP>, "prNames": [...]}.
-- The XP amount itself is already in `amount`; this records WHY, so the number is never worked out
-- again from history that may change (for example after an import or an edit).
-- Safe to run more than once, on top of 0001 to 0005.

alter table public.xp_events
  add column if not exists detail jsonb not null default '{}';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'xp_events_detail_is_object') then
    alter table public.xp_events
      add constraint xp_events_detail_is_object check (jsonb_typeof(detail) = 'object');
  end if;
end
$$;

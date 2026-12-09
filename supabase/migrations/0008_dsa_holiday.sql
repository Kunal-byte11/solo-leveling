-- 0008: the holiday DSA quest (5 problems a day). Run it AFTER 0007_dsa_progress.sql.
--
-- Changes to dsa_progress:
--   * a new result, 'memory' ("Redid it from memory"),
--   * a new column `slot` saying what kind of result a row is: 'new', 'redo', 'memory', or 'bonus'
--     (the separate redo bonus quest). Rows saved before this migration keep slot = null,
--   * the minimum time depends on the result: 10 minutes for 'alone' and 'hints',
--     5 minutes for 'solution' and 'memory' (the app's MIN_MINUTES_FOR; a test keeps the two equal),
--   * 'memory' cannot be saved on a 'new' slot, because a new problem has nothing to remember.
-- Nothing else changes. One result per problem per day and one skip per day still hold.
-- Safe to run more than once. Existing rows stay valid.
alter table public.dsa_progress add column if not exists slot text;

alter table public.dsa_progress drop constraint if exists dsa_progress_slot_check;
alter table public.dsa_progress add constraint dsa_progress_slot_check
  check (slot is null or slot in ('new', 'redo', 'memory', 'bonus'));

alter table public.dsa_progress drop constraint if exists dsa_progress_result_check;
alter table public.dsa_progress add constraint dsa_progress_result_check
  check (result is null or result in ('alone', 'hints', 'solution', 'memory'));

alter table public.dsa_progress drop constraint if exists dsa_progress_shape;
alter table public.dsa_progress add constraint dsa_progress_shape check (
  (skipped and result is null and minutes is null and slot is null)
  or (
    not skipped and result is not null and minutes is not null
    and minutes >= (case when result in ('solution', 'memory') then 5 else 10 end)
  )
);

alter table public.dsa_progress drop constraint if exists dsa_progress_memory_slot;
alter table public.dsa_progress add constraint dsa_progress_memory_slot
  check (result is distinct from 'memory' or coalesce(slot, '') in ('redo', 'memory', 'bonus'));

-- Run in the Supabase SQL Editor. Replace the email below with YOUR account's email.
-- Removes anything the temporary Task 3 shortcut created: completions whose proof
-- is placeholder text, their XP events, and the removed "clean" quest.
-- Step 1 only LOOKS. Read the result, then run step 2.

-- ---------- Step 1: review ----------
with me as (select id from auth.users where email = 'YOUR_EMAIL_HERE')
select q.day, q.slug, c.proof
from public.quest_completions c
join public.quests q on q.id = c.quest_id
where c.user_id = (select id from me)
  and c.proof::text ~* '(debug (problem|session|squat)|placeholder (approach|sentence|summary))'
order by q.day, q.slug;

-- ---------- Step 2: delete (uncomment to run) ----------
-- with me as (select id from auth.users where email = 'YOUR_EMAIL_HERE'),
-- fake as (
--   select c.quest_id from public.quest_completions c
--   where c.user_id = (select id from me)
--     and c.proof::text ~* '(debug (problem|session|squat)|placeholder (approach|sentence|summary))'
-- ),
-- ev as (delete from public.xp_events where quest_id in (select quest_id from fake) returning 1)
-- delete from public.quest_completions where quest_id in (select quest_id from fake);
--
-- delete from public.quests
-- where slug = 'clean' and user_id = (select id from auth.users where email = 'YOUR_EMAIL_HERE');

-- ---------- Step 3 (only if you tapped quests on your real account) ----------
-- The XP those taps gave is still on your player row. If you are at the very start
-- anyway, reset it. DESTRUCTIVE: only run this if you want level 1 again.
-- update public.players set level = 1, xp = 0 where user_id = (select id from auth.users where email = 'YOUR_EMAIL_HERE');
-- update public.stats   set value = 10          where user_id = (select id from auth.users where email = 'YOUR_EMAIL_HERE');
-- update public.streaks set current = 0, best = 0, last_complete_day = null, forgive_available = true
--   where user_id = (select id from auth.users where email = 'YOUR_EMAIL_HERE');

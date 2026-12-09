-- 0004: a completion or XP event may only reference a quest owned by the SAME user.
-- Without this, user B could insert a completion pointing at user A's quest id
-- (RLS only checks B's own user_id), and the unique(quest_id) constraint would
-- then stop A from ever completing that quest.

alter table public.quests
  add constraint quests_id_user_unique unique (id, user_id);

alter table public.quest_completions
  drop constraint quest_completions_quest_id_fkey;
alter table public.quest_completions
  add constraint quest_completions_quest_owner_fkey
  foreign key (quest_id, user_id)
  references public.quests (id, user_id) on delete cascade;

alter table public.xp_events
  drop constraint xp_events_quest_id_fkey;
alter table public.xp_events
  add constraint xp_events_quest_owner_fkey
  foreign key (quest_id, user_id)
  references public.quests (id, user_id) on delete set null (quest_id);

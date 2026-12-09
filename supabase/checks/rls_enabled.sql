-- Run in the Supabase SQL editor. Expect ZERO rows.
-- Lists any table in public that does not have RLS enabled.
select c.relname as table_without_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and not c.relrowsecurity;

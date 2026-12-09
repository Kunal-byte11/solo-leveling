-- Run in the Supabase SQL editor. Every table should show 4 policies
-- (profiles shows 2: select and update).
select tablename, count(*) as policies
from pg_policies
where schemaname = 'public'
group by tablename
order by tablename;

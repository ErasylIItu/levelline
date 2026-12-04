-- The 300-student load test is done: remove the temporary helpers from 20261204000300
-- and change marks left behind by deleted test accounts.
drop function if exists public.loadtest_setup(uuid, uuid[]);
drop function if exists public.loadtest_touch(uuid);
drop function if exists public.loadtest_cleanup();
delete from pilot_private.sync_marks m where not exists (select 1 from auth.users u where u.id = m.user_id);

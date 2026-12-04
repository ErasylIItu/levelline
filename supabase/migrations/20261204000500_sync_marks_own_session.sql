-- Don't make a device re-download everything after its own change.
-- The site already applies its own answers, comments and saves locally, so a change made
-- from one login session should not look "new" to that same session. Every other session
-- (the teacher, the student's other devices) still sees the mark move.
--
-- own_session: the session behind the latest run of the user's own changes (null = someone else changed it).
-- prev_mark:   the mark just before that run; that session is told this value instead of the new one.
alter table pilot_private.sync_marks
  add column if not exists own_session uuid,
  add column if not exists prev_mark bigint;

create or replace function pilot_private.bump_sync(ids uuid[])
 returns void language sql security definer set search_path to '' as $$
  with me as (
    select (select auth.uid()) as uid,
           nullif((select auth.jwt()) ->> 'session_id', '')::uuid as sess
  )
  insert into pilot_private.sync_marks as s (user_id, mark, own_session, prev_mark)
    select x.id, nextval('pilot_private.sync_mark_seq'),
           case when x.id = me.uid then me.sess end,
           case when x.id = me.uid and me.sess is not null then 0 end
    from (select distinct id from unnest(ids) id where id is not null order by id) x, me
  on conflict (user_id) do update set
    prev_mark = case
      when excluded.own_session is null then null                          -- someone else changed it
      when s.own_session = excluded.own_session then s.prev_mark           -- same session keeps changing
      else s.mark end,                                                      -- a new run of own changes
    own_session = excluded.own_session,
    mark = excluded.mark;
$$;

create or replace function public.prototype_version()
 returns bigint language sql stable security definer set search_path to '' as $$
  select coalesce((
    select case when s.own_session is not null
                 and s.own_session = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
                then s.prev_mark else s.mark end
    from pilot_private.sync_marks s where s.user_id = (select auth.uid())), 0);
$$;
revoke all on function public.prototype_version() from public, anon;
grant execute on function public.prototype_version() to authenticated;
revoke all on function pilot_private.bump_sync(uuid[]) from public, anon, authenticated;

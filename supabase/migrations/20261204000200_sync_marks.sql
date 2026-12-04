-- Cheap "has anything changed for me?" check.
-- Every user has a change mark. Triggers move it forward whenever something that user
-- sees in prototype_state() changes. The site asks prototype_version() every 20 s
-- (one primary-key lookup) and downloads the full state only when the mark moved.

create sequence if not exists pilot_private.sync_mark_seq;

create table if not exists pilot_private.sync_marks (
  user_id uuid primary key,
  mark bigint not null
);
alter table pilot_private.sync_marks enable row level security;
revoke all on pilot_private.sync_marks from public, anon, authenticated;

create or replace function pilot_private.bump_sync(ids uuid[])
 returns void language sql security definer set search_path to '' as $$
  insert into pilot_private.sync_marks as s (user_id, mark)
    select id, nextval('pilot_private.sync_mark_seq')
    from (select distinct id from unnest(ids) id where id is not null order by id) x
  on conflict (user_id) do update set mark = excluded.mark;
$$;

-- People connected to a user through class rosters (their teachers and their students).
create or replace function pilot_private.sync_peers(person uuid)
 returns uuid[] language sql stable security definer set search_path to '' as $$
  select array(
    select person
    union select r.student_id from pilot_private.prototype_roster r where r.teacher_id = person
    union select r.teacher_id from pilot_private.prototype_roster r where r.student_id = person);
$$;

create or replace function pilot_private.sync_touch()
 returns trigger language plpgsql security definer set search_path to '' as $$
declare
  row_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  row_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  ids uuid[] := '{}';
  r jsonb;
begin
  foreach r in array array_remove(array[row_new, row_old], null) loop
    if tg_table_name = 'prototype_workspaces' then
      -- Lessons and classes of a teacher are visible to every student on the roster.
      ids := ids || pilot_private.sync_peers((r->>'teacher_id')::uuid);
    elsif tg_table_name in ('prototype_responses', 'prototype_completions', 'prototype_roster') then
      ids := ids || array[(r->>'teacher_id')::uuid, (r->>'student_id')::uuid];
    elsif tg_table_name in ('prototype_preferences', 'teachers') then
      ids := ids || (r->>'user_id')::uuid;
    elsif tg_table_name = 'pilot_profiles' then
      -- A new name is shown to the user's teachers and students.
      ids := ids || pilot_private.sync_peers((r->>'user_id')::uuid);
    end if;
  end loop;
  perform pilot_private.bump_sync(ids);
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['pilot_private.prototype_workspaces', 'pilot_private.prototype_responses',
    'pilot_private.prototype_completions', 'pilot_private.prototype_roster', 'pilot_private.prototype_preferences',
    'pilot_private.teachers', 'public.pilot_profiles'] loop
    execute format('drop trigger if exists sync_touch on %s', t);
    execute format('create trigger sync_touch after insert or update or delete on %s for each row execute function pilot_private.sync_touch()', t);
  end loop;
end $$;

create or replace function public.prototype_version()
 returns bigint language sql stable security definer set search_path to '' as $$
  select coalesce((select mark from pilot_private.sync_marks where user_id = (select auth.uid())), 0);
$$;
revoke all on function public.prototype_version() from public, anon;
grant execute on function public.prototype_version() to authenticated;

revoke all on function pilot_private.bump_sync(uuid[]) from public, anon, authenticated;
revoke all on function pilot_private.sync_peers(uuid) from public, anon, authenticated;
revoke all on function pilot_private.sync_touch() from public, anon, authenticated;

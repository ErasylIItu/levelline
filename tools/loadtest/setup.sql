-- TEMPORARY helpers for tools/loadtest-real.mjs. Only for a test server (the Servercore trial, the test copy):
-- never run this on the live database. They touch only accounts named loadtest-*@example.com.
-- Remove after the test: select public.loadtest_cleanup(); then drop the four functions (see the end of the file).

-- Gives a load-test teacher a copy of a real workspace (all lessons) and puts the load-test students into one class.
-- The copy goes through pilot_private.prototype_workspaces, so the workspace_split trigger makes the pieces students read.
create or replace function public.loadtest_setup(p_source uuid, p_class text, p_teacher uuid, p_students uuid[])
 returns jsonb language plpgsql security definer set search_path to '' as $$
declare src jsonb;
begin
  if exists (select 1 from auth.users where id = any(p_students || p_teacher) and email not like 'loadtest-%@example.com') then
    raise exception 'loadtest_setup: only loadtest accounts';
  end if;
  select content into src from pilot_private.prototype_workspaces where teacher_id = p_source;
  if src is null then raise exception 'loadtest_setup: no workspace %', p_source; end if;
  if not exists (select 1 from jsonb_array_elements(src->'classes') c where c->>'id' = p_class) then
    raise exception 'loadtest_setup: no class % in the workspace', p_class;
  end if;
  -- The classes now belong to the load-test teacher; every lesson of the chosen class is opened.
  src := jsonb_set(src, '{classes}', (select jsonb_agg(case when c->>'id' = p_class
      then jsonb_set(c || jsonb_build_object('teacherId', p_teacher::text), '{lessons}',
        (select coalesce(jsonb_agg(l || '{"open": true, "mode": "open"}'::jsonb), '[]') from jsonb_array_elements(c->'lessons') l))
      else c || jsonb_build_object('teacherId', p_teacher::text) end) from jsonb_array_elements(src->'classes') c));
  insert into pilot_private.teachers (user_id) values (p_teacher) on conflict do nothing;
  insert into pilot_private.prototype_workspaces (teacher_id, revision, content) values (p_teacher, 1, src)
    on conflict (teacher_id) do update set content = excluded.content, revision = pilot_private.prototype_workspaces.revision + 1;
  insert into pilot_private.prototype_roster (teacher_id, class_id, student_id)
    select p_teacher, p_class, s from unnest(p_students) s on conflict do nothing;
  return jsonb_build_object('class', p_class, 'students', cardinality(p_students),
    'lessons', (select count(*) from pilot_private.workspace_lessons where teacher_id = p_teacher));
end $$;

-- The answer keys of the lessons a load-test student (or teacher) can see: lesson -> exercise -> rules.
-- The script needs them to answer the way a real student does (gap by gap, sometimes wrong).
create or replace function public.loadtest_plan()
 returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if not exists (select 1 from auth.users where id = me and email like 'loadtest-%@example.com') then return null; end if;
  return (select coalesce(jsonb_object_agg(l.lesson_id, l.keys), '{}') from pilot_private.workspace_lessons l
    where l.teacher_id = me or l.teacher_id in (select r.teacher_id from pilot_private.prototype_roster r where r.student_id = me));
end $$;

-- Like a teacher saving a lesson: the revision and the change marks move, so every student downloads the state again.
create or replace function public.loadtest_touch()
 returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if not exists (select 1 from auth.users where id = me and email like 'loadtest-%@example.com') then return; end if;
  update pilot_private.prototype_workspaces set revision = revision + 1 where teacher_id = me;
  perform pilot_private.bump_sync(array_append(array(
    select student_id from pilot_private.prototype_roster where teacher_id = me), me));
end $$;

create or replace function public.loadtest_cleanup()
 returns jsonb language plpgsql security definer set search_path to '' as $$
declare ids uuid[]; removed int;
begin
  select array_agg(id) into ids from auth.users where email like 'loadtest-%@example.com';
  delete from pilot_private.prototype_workspaces where teacher_id = any(coalesce(ids, '{}'));
  delete from pilot_private.sync_marks where user_id = any(coalesce(ids, '{}'));
  delete from auth.users where id = any(coalesce(ids, '{}'));
  get diagnostics removed = row_count;
  return jsonb_build_object('removed_users', removed);
end $$;

revoke all on function public.loadtest_setup(uuid, text, uuid, uuid[]), public.loadtest_plan(), public.loadtest_touch(), public.loadtest_cleanup()
  from public, anon, authenticated;
grant execute on function public.loadtest_setup(uuid, text, uuid, uuid[]), public.loadtest_cleanup() to service_role;
grant execute on function public.loadtest_plan(), public.loadtest_touch() to authenticated;

-- After the test:
--   select public.loadtest_cleanup();
--   drop function public.loadtest_setup(uuid, text, uuid, uuid[]), public.loadtest_plan(), public.loadtest_touch(), public.loadtest_cleanup();

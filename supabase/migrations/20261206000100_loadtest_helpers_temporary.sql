-- TEMPORARY helpers for tools/loadtest.mjs (500-student, 60-minute run). Callable only with the secret (service_role) key.
-- They only touch accounts named loadtest-*@example.com. Drop them after the load test:
--   drop function public.loadtest_setup(uuid, uuid[]), public.loadtest_touch(uuid), public.loadtest_cleanup();
create or replace function public.loadtest_setup(p_teacher uuid, p_students uuid[])
 returns jsonb language plpgsql security definer set search_path to '' as $$
declare src uuid := '5cb5163e-a3da-4ff3-b3c8-02e57354e604'; cls text := 'c5johh4f';
begin
  if exists (select 1 from auth.users where id = any(p_students || p_teacher) and email not like 'loadtest-%@example.com') then
    raise exception 'loadtest_setup: only loadtest accounts';
  end if;
  insert into pilot_private.teachers (user_id) values (p_teacher) on conflict do nothing;
  insert into pilot_private.prototype_workspaces (teacher_id, revision, content)
    select p_teacher, 1, content from pilot_private.prototype_workspaces where teacher_id = src
    on conflict (teacher_id) do nothing;
  insert into pilot_private.prototype_roster (teacher_id, class_id, student_id)
    select p_teacher, cls, s from unnest(p_students) s on conflict do nothing;
  return jsonb_build_object('class', cls, 'students', cardinality(p_students));
end $$;

-- Like a teacher saving a lesson: bump the revision and the change marks of the teacher and the class,
-- so every student's next "has anything changed?" says yes and the lesson is downloaded again.
create or replace function public.loadtest_touch(p_teacher uuid)
 returns void language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from auth.users where id = p_teacher and email like 'loadtest-%@example.com') then return; end if;
  update pilot_private.prototype_workspaces set revision = revision + 1 where teacher_id = p_teacher;
  perform pilot_private.bump_sync(array_append(array(
    select student_id from pilot_private.prototype_roster where teacher_id = p_teacher), p_teacher));
end $$;

create or replace function public.loadtest_cleanup()
 returns jsonb language plpgsql security definer set search_path to '' as $$
declare ids uuid[]; removed int;
begin
  select array_agg(id) into ids from auth.users where email like 'loadtest-%@example.com';
  delete from pilot_private.sync_marks where user_id = any(coalesce(ids, '{}'));
  delete from auth.users where id = any(coalesce(ids, '{}'));
  get diagnostics removed = row_count;
  return jsonb_build_object('removed_users', removed);
end $$;

revoke all on function public.loadtest_setup(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.loadtest_touch(uuid) from public, anon, authenticated;
revoke all on function public.loadtest_cleanup() from public, anon, authenticated;
grant execute on function public.loadtest_setup(uuid, uuid[]) to service_role;
grant execute on function public.loadtest_touch(uuid) to service_role;
grant execute on function public.loadtest_cleanup() to service_role;

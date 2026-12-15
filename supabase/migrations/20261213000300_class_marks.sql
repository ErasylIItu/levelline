-- Answers of one class no longer wait for each other.
--
-- Every answer moved the change mark of the teacher (one row in sync_marks), so all students of a class
-- queued on that row; on 2026-12-12 the database log showed these waits at about 890 students at once.
-- Now a student's answer writes its own row in class_marks, and the teacher's mark is the own mark
-- plus the sum over the class. The sum (not the maximum) also notices answers that are committed out of order.
-- Goes after 20261213000200_fast_answers.sql. Works with every version of the site.

create table if not exists pilot_private.class_marks (
  teacher_id uuid not null,
  student_id uuid not null,
  mark bigint not null,
  primary key (teacher_id, student_id)
) with (fillfactor = 70);
alter table pilot_private.class_marks enable row level security;
revoke all on pilot_private.class_marks from public, anon, authenticated;

create or replace function pilot_private.sync_touch() returns trigger
 language plpgsql security definer set search_path to '' as $function$
declare
  teacher uuid;
  student uuid;
begin
  -- In a trigger the missing side (OLD on insert, NEW on delete) is null.
  if tg_table_name in ('prototype_responses', 'prototype_completions') then
    teacher := coalesce(new.teacher_id, old.teacher_id);
    student := coalesce(new.student_id, old.student_id);
    if (select auth.uid()) is not distinct from teacher then
      perform pilot_private.bump_sync(array[teacher, student]);   -- a comment of the teacher
    else
      perform pilot_private.bump_sync(array[student]);
      insert into pilot_private.class_marks as c (teacher_id, student_id, mark)
        values (teacher, student, nextval('pilot_private.sync_mark_seq'))
        on conflict (teacher_id, student_id) do update set mark = excluded.mark;
    end if;
  elsif tg_table_name = 'prototype_workspaces' then
    -- Lessons and classes of a teacher are visible to every student on the roster.
    perform pilot_private.bump_sync(pilot_private.sync_peers(coalesce(new.teacher_id, old.teacher_id)));
  elsif tg_table_name = 'prototype_roster' then
    perform pilot_private.bump_sync(array[new.teacher_id, new.student_id, old.teacher_id, old.student_id]);
  elsif tg_table_name in ('prototype_preferences', 'teachers') then
    perform pilot_private.bump_sync(array[new.user_id, old.user_id]);
  elsif tg_table_name = 'pilot_profiles' then
    -- A name is visible to the people around.
    perform pilot_private.bump_sync(pilot_private.sync_peers(coalesce(new.user_id, old.user_id)));
  end if;
  return null;
end;
$function$;

create or replace function public.prototype_version() returns bigint
 language sql stable security definer set search_path to '' as $function$
  select coalesce((
    select case when s.own_session is not null
                 and s.own_session = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
                then s.prev_mark else s.mark end
    from pilot_private.sync_marks s where s.user_id = (select auth.uid())), 0)
  + coalesce((select sum(c.mark) from pilot_private.class_marks c where c.teacher_id = (select auth.uid())), 0)::bigint;
$function$;

-- Functions of the first pilot that the site does not call any more, and a maintenance function of Supabase:
-- nobody needs to reach them from a browser.
revoke execute on function public.pilot_comment(uuid, text), public.pilot_finish(uuid, boolean),
  public.pilot_submit(uuid, uuid, jsonb), public.pilot_create_class(text), public.pilot_add_student(uuid, text),
  public.pilot_create_lesson(text, text, jsonb), public.pilot_publish_lesson(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

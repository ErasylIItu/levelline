-- Stage 3 (2026-12-19): a student's review of a lesson. Goes after 20261219000200_final_test.sql.
-- Tried on the test copy (tools/test-db). NOT applied to the live database yet.
--
--   * After «Закончить урок» the student may give 1-5 stars and an optional comment (up to 1000 characters). Not required.
--   * One review per student and lesson in a group; the student may change it.
--   * Seen only by the admins and by the curator of that group. Other students never see it.
--   * Deleting the account deletes the reviews (foreign key to auth.users).

create table if not exists pilot_private.lesson_reviews (
  teacher_id uuid not null,
  class_id text not null,
  lesson_id text not null,
  student_id uuid not null references auth.users (id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  body text not null default '' check (char_length(body) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, class_id, lesson_id, student_id)
);
create index if not exists lesson_reviews_student_idx on pilot_private.lesson_reviews (student_id);
alter table pilot_private.lesson_reviews enable row level security;
revoke all on pilot_private.lesson_reviews from public, anon, authenticated, service_role;

-- The student saves or changes their review. Only for a lesson of their own group that they have finished.
create or replace function public.prototype_review_save(p_class text, p_lesson text, p_stars integer, p_text text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  actor uuid := auth.uid();
  owner uuid;
  words text := btrim(coalesce(p_text, ''));
  saved pilot_private.lesson_reviews;
begin
  if actor is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select r.teacher_id into owner from pilot_private.prototype_roster r
    where r.class_id = p_class and r.student_id = actor limit 1;
  if owner is null or not exists (select 1 from pilot_private.prototype_completions c
      where c.teacher_id = owner and c.class_id = p_class and c.lesson_id = p_lesson and c.student_id = actor) then
    raise exception 'Review access denied' using errcode = '42501';
  end if;
  if p_stars is null or p_stars < 1 or p_stars > 5 or char_length(words) > 1000 then
    raise exception 'Invalid review' using errcode = '22023';
  end if;
  insert into pilot_private.lesson_reviews as v (teacher_id, class_id, lesson_id, student_id, stars, body)
    values (owner, p_class, p_lesson, actor, p_stars, words)
    on conflict (teacher_id, class_id, lesson_id, student_id)
    do update set stars = excluded.stars, body = excluded.body, updated_at = now()
    returning * into saved;
  return jsonb_build_object('lesson', saved.lesson_id, 'stars', saved.stars, 'text', saved.body,
    'at', (extract(epoch from saved.updated_at) * 1000)::bigint);
end;
$function$;

-- The student's own reviews in a group: { lessonId: { stars, text, at } }.
create or replace function public.prototype_review_mine(p_class text)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(jsonb_object_agg(v.lesson_id, jsonb_build_object('stars', v.stars, 'text', v.body,
      'at', (extract(epoch from v.updated_at) * 1000)::bigint)), '{}'::jsonb)
  from pilot_private.lesson_reviews v
  where v.class_id = p_class and v.student_id = (select auth.uid());
$function$;

-- All reviews of a group, for its admins and its curator: [{ student, lesson, stars, text, at }], newest first.
create or replace function public.prototype_reviews(p_class text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  owner uuid := pilot_private.staff_desk(p_class);
begin
  if owner is null then raise exception 'Reviews access denied' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('student', v.student_id, 'lesson', v.lesson_id, 'stars', v.stars, 'text', v.body,
      'at', (extract(epoch from v.updated_at) * 1000)::bigint) order by v.updated_at desc), '[]'::jsonb)
    from pilot_private.lesson_reviews v where v.teacher_id = owner and v.class_id = p_class);
end;
$function$;

-- Numbers for the admin's course page: [{ class, lesson, n, sum }] over all groups of the admin's workspace.
create or replace function public.prototype_review_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  owner uuid := pilot_private.require_teacher();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('class', x.class_id, 'lesson', x.lesson_id, 'n', x.n, 'sum', x.total)), '[]'::jsonb)
    from (select v.class_id, v.lesson_id, count(*) as n, sum(v.stars) as total
      from pilot_private.lesson_reviews v where v.teacher_id = owner group by v.class_id, v.lesson_id) x);
end;
$function$;

revoke all on function public.prototype_review_save(text, text, integer, text), public.prototype_review_mine(text),
  public.prototype_reviews(text), public.prototype_review_summary() from public, anon, authenticated, service_role;
grant execute on function public.prototype_review_save(text, text, integer, text), public.prototype_review_mine(text),
  public.prototype_reviews(text), public.prototype_review_summary() to authenticated;

-- When the first admin hands over the workspace, the reviews move with it. Same as in 20261219000100_roles.sql plus one line.
create or replace function pilot_private.desk_move(old uuid, heir uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  -- The lessons, groups and answers move to another admin, who becomes the first one. Links to lesson files stay as they are.
  insert into pilot_private.prototype_workspaces as h (teacher_id, revision, content)
    select heir, w.revision + 1, w.content || jsonb_build_object(
      'classes', (select coalesce(jsonb_agg(c || jsonb_build_object('teacherId', heir) order by n), '[]'::jsonb) from jsonb_array_elements(coalesce(w.content->'classes', '[]'::jsonb)) with ordinality x(c, n)),
      'materials', (select coalesce(jsonb_agg(m || jsonb_build_object('ownerId', heir) order by n), '[]'::jsonb) from jsonb_array_elements(coalesce(w.content->'materials', '[]'::jsonb)) with ordinality x(m, n)))
    from pilot_private.prototype_workspaces w where w.teacher_id = old
    on conflict (teacher_id) do update set content = excluded.content, revision = greatest(h.revision, excluded.revision) + 1;
  update pilot_private.prototype_roster set teacher_id = heir where teacher_id = old;
  update pilot_private.prototype_responses set teacher_id = heir where teacher_id = old;
  update pilot_private.prototype_completions set teacher_id = heir where teacher_id = old;
  update pilot_private.lesson_reviews set teacher_id = heir where teacher_id = old;
  update pilot_private.group_curators set teacher_id = heir where teacher_id = old;
  update pilot_private.ai_checks set teacher_id = heir where teacher_id = old;
  insert into pilot_private.ai_teachers (teacher_id) select heir from pilot_private.ai_teachers where teacher_id = old on conflict do nothing;
  delete from pilot_private.class_marks where teacher_id = old;
  update pilot_private.teachers set desk_id = heir where desk_id = old and user_id <> heir;
  update pilot_private.teachers set desk_id = null where user_id = heir;
  update pilot_private.teachers set desk_id = heir where user_id = old;
  delete from pilot_private.prototype_workspaces where teacher_id = old;
  perform pilot_private.bump_sync(pilot_private.sync_peers(heir));
end;
$$;
revoke all on function pilot_private.desk_move(uuid, uuid) from public, anon, authenticated, service_role;

-- A student goes to another group with all answers, results and reviews. Same as in 20261219000100_roles.sql plus the reviews.
create or replace function public.prototype_move_student(p_from text, p_to text, p_student uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare teacher uuid := pilot_private.require_teacher();
begin
  if p_from = p_to or pilot_private.staff_desk(p_from) is distinct from teacher or pilot_private.staff_desk(p_to) is distinct from teacher then
    raise exception 'Class access denied' using errcode = '42501';
  end if;
  delete from pilot_private.prototype_roster where teacher_id = teacher and class_id = p_from and student_id = p_student;
  if not found then raise exception 'Class access denied' using errcode = '42501'; end if;
  insert into pilot_private.prototype_roster (teacher_id, class_id, student_id) values (teacher, p_to, p_student) on conflict do nothing;
  -- Work already done in the new group stays only where the old group has none.
  delete from pilot_private.prototype_responses n where n.teacher_id = teacher and n.class_id = p_to and n.student_id = p_student
    and exists (select 1 from pilot_private.prototype_responses o where o.teacher_id = teacher and o.class_id = p_from
      and o.student_id = p_student and o.exercise_id = n.exercise_id);
  update pilot_private.prototype_responses set class_id = p_to where teacher_id = teacher and class_id = p_from and student_id = p_student;
  delete from pilot_private.prototype_completions n where n.teacher_id = teacher and n.class_id = p_to and n.student_id = p_student
    and exists (select 1 from pilot_private.prototype_completions o where o.teacher_id = teacher and o.class_id = p_from
      and o.student_id = p_student and o.lesson_id = n.lesson_id);
  update pilot_private.prototype_completions set class_id = p_to where teacher_id = teacher and class_id = p_from and student_id = p_student;
  delete from pilot_private.lesson_reviews n where n.teacher_id = teacher and n.class_id = p_to and n.student_id = p_student
    and exists (select 1 from pilot_private.lesson_reviews o where o.teacher_id = teacher and o.class_id = p_from
      and o.student_id = p_student and o.lesson_id = n.lesson_id);
  update pilot_private.lesson_reviews set class_id = p_to where teacher_id = teacher and class_id = p_from and student_id = p_student;
  update pilot_private.ai_checks set class_id = p_to where teacher_id = teacher and class_id = p_from and student_id = p_student;
end;
$$;

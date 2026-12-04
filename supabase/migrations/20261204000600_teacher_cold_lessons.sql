-- Keep the teacher's data light as answers pile up over the school year.
-- A lesson in a class is "cold" when nothing happened in it (no answer, comment or completion)
-- for 30 days. For cold lessons the teacher gets only a summary per student
-- (how many tasks are done, how many answers wait for a check); the answers themselves are
-- loaded with prototype_lesson_answers() when the teacher opens that lesson.
-- Students are not affected: they always get all of their own answers.

create or replace function public.prototype_state()
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  actor uuid := auth.uid();
  teacher boolean;
  account record;
  result jsonb;
  cutoff bigint := (extract(epoch from now() - interval '30 days') * 1000)::bigint;
begin
  select * into account from public.pilot_setup_profile();
  teacher := account.is_teacher;
  with visible_classes as (
    select w.teacher_id, c->>'id' as class_id, c, w.content
    from pilot_private.prototype_workspaces w
    cross join lateral jsonb_array_elements(w.content->'classes') c
    where w.teacher_id = actor or exists (select 1 from pilot_private.prototype_roster r
      where r.teacher_id = w.teacher_id and r.class_id = c->>'id' and r.student_id = actor)
  ),
  people as (
    select actor as id
    union select distinct teacher_id from visible_classes
    union select student_id from pilot_private.prototype_roster where teacher_id = actor
  ),
  -- Which lesson every exercise of the teacher belongs to.
  ex_map as (
    select w.teacher_id, l.key as lesson_id, e->>'id' as exercise_id, (e->'hidden') = 'true'::jsonb as hidden
    from pilot_private.prototype_workspaces w
    cross join lateral jsonb_each(case when jsonb_typeof(w.content->'lessons') = 'object' then w.content->'lessons' else '{}' end) l
    cross join lateral jsonb_array_elements(case when jsonb_typeof(l.value->'sections') = 'array' then l.value->'sections' else '[]' end) s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'ex') = 'array' then s->'ex' else '[]' end) e
    where teacher and w.teacher_id = actor
  ),
  teacher_responses as (
    select s.*, m.lesson_id, m.hidden,
      case when jsonb_typeof(s.answer->'at') = 'number' then (s.answer->>'at')::bigint else 0 end as answer_at,
      case when jsonb_typeof(s.comment->'at') = 'number' then (s.comment->>'at')::bigint else 0 end as comment_at
    from pilot_private.prototype_responses s join ex_map m using (teacher_id, exercise_id)
    where s.teacher_id = actor
  ),
  activity as (
    select class_id, lesson_id, max(greatest(answer_at, comment_at)) as last_ms from teacher_responses group by 1, 2
    union all
    select class_id, lesson_id, max((extract(epoch from finished_at) * 1000)::bigint)
    from pilot_private.prototype_completions where teacher and teacher_id = actor group by 1, 2
  ),
  cold as (
    select class_id, lesson_id from activity group by 1, 2 having max(last_ms) < cutoff
  ),
  cold_responses as (
    select r.* from teacher_responses r join cold c using (class_id, lesson_id)
  )
  select jsonb_build_object(
    'teacher', teacher,
    'revision', coalesce((select revision from pilot_private.prototype_workspaces where teacher_id = actor), 0),
    'materials', coalesce((select content->'materials' from pilot_private.prototype_workspaces where teacher_id = actor), '[]'::jsonb),
    'events', coalesce((select content->'events' from pilot_private.prototype_workspaces where teacher_id = actor), '[]'::jsonb),
    'lessons', case when teacher then coalesce((select content->'lessons' from pilot_private.prototype_workspaces where teacher_id = actor), '{}'::jsonb)
      else coalesce((select jsonb_object_agg(a->>'id', v.content->'publicLessons'->(a->>'id'))
        from visible_classes v cross join lateral jsonb_array_elements(v.c->'lessons') a
        where a->'open' = 'true'::jsonb and v.content->'publicLessons' ? (a->>'id')), '{}'::jsonb) end,
    'classes', coalesce((select jsonb_agg(v.c || jsonb_build_object(
      'students', case when teacher then coalesce((select jsonb_agg(r.student_id)
        from pilot_private.prototype_roster r where r.teacher_id = v.teacher_id and r.class_id = v.class_id), '[]'::jsonb)
        else jsonb_build_array(actor) end,
      'lessons', case when teacher then v.c->'lessons' else coalesce((select jsonb_agg(a order by n)
        from jsonb_array_elements(v.c->'lessons') with ordinality as x(a,n)
        where a->'open' = 'true'::jsonb and v.content->'publicLessons' ? (a->>'id')), '[]'::jsonb) end))
      from visible_classes v), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', u.id,
      'name', coalesce(p.display_name, left(nullif(btrim(u.raw_user_meta_data->>'display_name'), ''), 80), 'Ученик'),
      'role', case when exists (select 1 from pilot_private.teachers t where t.user_id = u.id) then 'teacher' else 'student' end,
      'email', case when u.id = actor then u.email else '' end))
      from people i join auth.users u on u.id = i.id left join public.pilot_profiles p on p.user_id = u.id), '[]'::jsonb),
    'answers', coalesce((select jsonb_object_agg(concat_ws('|', s.student_id,s.class_id,s.exercise_id), s.answer)
      from pilot_private.prototype_responses s join visible_classes v using(teacher_id,class_id)
      where (teacher or s.student_id = actor)
        and not exists (select 1 from cold_responses c where c.teacher_id = s.teacher_id and c.class_id = s.class_id
          and c.student_id = s.student_id and c.exercise_id = s.exercise_id)), '{}'::jsonb),
    'comments', coalesce((select jsonb_object_agg(concat_ws('|', s.student_id,s.class_id,s.exercise_id), s.comment)
      from pilot_private.prototype_responses s join visible_classes v using(teacher_id,class_id)
      where s.comment is not null and (teacher or s.student_id = actor)
        and not exists (select 1 from cold_responses c where c.teacher_id = s.teacher_id and c.class_id = s.class_id
          and c.student_id = s.student_id and c.exercise_id = s.exercise_id)), '{}'::jsonb),
    'lessonCompletions', coalesce((select jsonb_object_agg(concat_ws('|', s.student_id,s.class_id,s.lesson_id),
      jsonb_build_object('at',(extract(epoch from s.finished_at)*1000)::bigint))
      from pilot_private.prototype_completions s join visible_classes v using(teacher_id,class_id)
      where teacher or s.student_id = actor), '{}'::jsonb),
    'coldLessons', coalesce((select jsonb_agg(concat_ws('|', class_id, lesson_id)) from cold), '[]'::jsonb),
    -- Per student in a cold lesson: tasks done (as the site counts them) and answers still waiting for the teacher.
    'lessonSummary', coalesce((select jsonb_object_agg(k, jsonb_build_object('done', done, 'wait', wait)) from (
      select concat_ws('|', student_id, class_id, lesson_id) as k,
        count(*) filter (where not hidden and (answer ? 'ok' or answer->'review' = 'true'::jsonb or answer->'done' = 'true'::jsonb)) as done,
        count(*) filter (where not (comment is not null and comment_at >= answer_at)
          and (answer->'review' = 'true'::jsonb or (answer ? 'ok' and answer->'ok' is distinct from 'true'::jsonb))) as wait
      from cold_responses group by 1) x), '{}'::jsonb),
    'personal', coalesce((select content from pilot_private.prototype_preferences where user_id = actor), '{}'::jsonb)
  ) into result;
  return result || jsonb_build_object('actor', actor);
end;
$function$;

-- Answers and comments of one lesson in one of the teacher's classes (for a cold lesson the teacher opened).
create or replace function public.prototype_lesson_answers(p_class text, p_lesson text)
 returns jsonb language sql stable security definer set search_path to '' as $$
  with ex as (
    select e->>'id' as exercise_id
    from pilot_private.prototype_workspaces w
    cross join lateral jsonb_array_elements(case when jsonb_typeof(w.content->'lessons'->p_lesson->'sections') = 'array'
      then w.content->'lessons'->p_lesson->'sections' else '[]' end) s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'ex') = 'array' then s->'ex' else '[]' end) e
    where w.teacher_id = (select auth.uid())
  ),
  rows as (
    select r.* from pilot_private.prototype_responses r join ex using (exercise_id)
    where r.teacher_id = (select auth.uid()) and r.class_id = p_class
  )
  select jsonb_build_object(
    'answers', coalesce((select jsonb_object_agg(concat_ws('|', student_id, class_id, exercise_id), answer) from rows), '{}'::jsonb),
    'comments', coalesce((select jsonb_object_agg(concat_ws('|', student_id, class_id, exercise_id), comment) from rows where comment is not null), '{}'::jsonb));
$$;
revoke all on function public.prototype_lesson_answers(text, text) from public, anon;
grant execute on function public.prototype_lesson_answers(text, text) to authenticated;

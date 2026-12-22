-- 2026-12-22. LIVE since 2026-12-23 (r82): there the table part went as state_fast, the functions together with answers_light.
-- Load test 2026-12-22, 1000 students: when a teacher saves a lesson, every open page loads the state again within 20 s.
-- prototype_state_lean built all 83 lessons (1.6 MB) and their md5 each time only to find that nothing had changed: ~105 ms of
-- processor time a student, 1000 students at once = processor at 99 % for 50 s and refusals (504).
-- Now the md5 and the title of a lesson are kept in the table, counted once when the lesson is saved. For a student the lessons
-- the browser already has are not even read. The answer is the same as before, field by field.
alter table pilot_private.workspace_lessons
  add column if not exists hash text generated always as (md5(public::text)) stored,
  add column if not exists title jsonb generated always as (public->'title') stored;

-- The body of prototype_state (same answer), with p_have = {lesson id: md5} the browser has; null = send everything.
create or replace function pilot_private.state_for(p_have jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  teacher boolean;   -- an admin
  staff boolean;     -- an admin or a curator
  desk uuid;         -- the workspace of an admin or a curator
  account record;
  result jsonb;
  cutoff bigint := (extract(epoch from now() - interval '30 days') * 1000)::bigint;
begin
  select * into account from public.pilot_setup_profile();
  teacher := account.is_teacher;
  staff := teacher or exists (select 1 from pilot_private.curators x where x.user_id = actor);
  desk := coalesce(pilot_private.desk_of(actor),
    (select g.teacher_id from pilot_private.group_curators g where g.user_id = actor order by g.added_at limit 1));
  with visible_classes as (
    -- content: only this group. The whole workspace is stored compressed and was unpacked again for every lesson (150 times a student).
    select w.teacher_id, c->>'id' as class_id, c,
      case when not staff then jsonb_build_object('keys', w.content->'keys', 'classes', jsonb_build_array(c)) end as content
    from pilot_private.workspace_core w
    cross join lateral jsonb_array_elements(w.content->'classes') c
    where case when teacher then w.teacher_id = desk
      when staff then w.teacher_id = desk and exists (select 1 from pilot_private.group_curators g
        where g.teacher_id = w.teacher_id and g.class_id = c->>'id' and g.user_id = actor)
      else exists (select 1 from pilot_private.prototype_roster r
        where r.teacher_id = w.teacher_id and r.class_id = c->>'id' and r.student_id = actor) end
  ),
  student_lessons as (
    select v.teacher_id, v.class_id, v.content, wl.public, wl.title, wl.hash, x.a, x.n,
      pilot_private.prototype_lesson_state(v.teacher_id, v.content, v.class_id, x.a->>'id', actor) as state
    from visible_classes v
    cross join lateral jsonb_array_elements(v.c->'lessons') with ordinality as x(a, n)
    join pilot_private.workspace_lessons wl on wl.teacher_id = v.teacher_id and wl.lesson_id = x.a->>'id' and wl.public is not null
    where not staff
  ),
  -- A curator sees only the lessons of the courses their groups belong to.
  curator_lessons as (
    select distinct x->>'id' as id from visible_classes v cross join lateral jsonb_array_elements(v.c->'lessons') x where staff and not teacher
  ),
  people as (
    select actor as id
    union select distinct teacher_id from visible_classes
    union select r.student_id from pilot_private.prototype_roster r join visible_classes v using (teacher_id, class_id) where staff
    union select unnest(pilot_private.staff_of(v.teacher_id, v.class_id)) from visible_classes v
  ),
  ex_map as (
    select w.teacher_id, l.key as lesson_id, e->>'id' as exercise_id, (e->'hidden') = 'true'::jsonb as hidden
    from pilot_private.prototype_workspaces w
    cross join lateral jsonb_each(case when jsonb_typeof(w.content->'lessons') = 'object' then w.content->'lessons' else '{}' end) l
    cross join lateral jsonb_array_elements(case when jsonb_typeof(l.value->'sections') = 'array' then l.value->'sections' else '[]' end) s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'ex') = 'array' then s->'ex' else '[]' end) e
    where staff and w.teacher_id = desk
  ),
  teacher_responses as (
    select s.*, m.lesson_id, m.hidden,
      case when jsonb_typeof(s.answer->'at') = 'number' then (s.answer->>'at')::bigint else 0 end as answer_at,
      case when jsonb_typeof(s.comment->'at') = 'number' then (s.comment->>'at')::bigint else 0 end as comment_at
    from pilot_private.prototype_responses s join ex_map m using (teacher_id, exercise_id)
    where s.teacher_id = desk and exists (select 1 from visible_classes v where v.class_id = s.class_id)
  ),
  activity as (
    select class_id, lesson_id, max(greatest(answer_at, comment_at)) as last_ms from teacher_responses group by 1, 2
    union all
    select class_id, lesson_id, max((extract(epoch from finished_at) * 1000)::bigint)
    from pilot_private.prototype_completions where staff and teacher_id = desk
      and class_id in (select v.class_id from visible_classes v) group by 1, 2
  ),
  cold as (
    select class_id, lesson_id from activity group by 1, 2 having max(last_ms) < cutoff
  ),
  cold_responses as (
    select r.* from teacher_responses r join cold c using (class_id, lesson_id)
  )
  select jsonb_build_object(
    'teacher', teacher,
    'curator', staff and not teacher,
    'desk', desk,
    'pending', (select q.state from pilot_private.admin_requests q where q.user_id = actor and not teacher),
    'requests', case when teacher then coalesce((select jsonb_agg(jsonb_build_object('id', q.user_id, 'email', u.email,
        'name', coalesce(p.display_name, ''), 'at', (extract(epoch from q.created_at) * 1000)::bigint) order by q.created_at)
      from pilot_private.admin_requests q join auth.users u on u.id = q.user_id left join public.pilot_profiles p on p.user_id = q.user_id
      where q.state = 'wait'), '[]'::jsonb) else '[]'::jsonb end,
    'curators', case when teacher then coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.name), x.email) from (
        select c.user_id as id, u.email::text as email, coalesce(p.display_name, '') as name
          from pilot_private.curators c join auth.users u on u.id = c.user_id left join public.pilot_profiles p on p.user_id = c.user_id
        union all select null, i.email, '' from pilot_private.curator_invites i) x), '[]'::jsonb) else '[]'::jsonb end,
    'admins', case when teacher then (select jsonb_agg(jsonb_build_object('id', t.user_id, 'email', u.email,
        'name', coalesce(p.display_name, ''), 'first', t.user_id = desk) order by t.user_id <> desk, u.email)
      from pilot_private.teachers t join auth.users u on u.id = t.user_id left join public.pilot_profiles p on p.user_id = t.user_id
      where coalesce(t.desk_id, t.user_id) = desk) else '[]'::jsonb end,
    'notices', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'text', n.body, 'link', n.link,
        'at', (extract(epoch from n.created_at) * 1000)::bigint) order by n.created_at desc)
      from (select * from pilot_private.notices x where x.user_id = actor order by x.created_at desc limit 40) n), '[]'::jsonb),
    'course', case when teacher then coalesce((select content->'course' from pilot_private.prototype_workspaces where teacher_id = desk), '[]'::jsonb) else '[]'::jsonb end,
    'revision', coalesce((select revision from pilot_private.prototype_workspaces where teacher_id = desk and teacher), 0),
    'materials', case when teacher then coalesce((select content->'materials' from pilot_private.prototype_workspaces where teacher_id = desk), '[]'::jsonb)
      when staff then coalesce((select jsonb_agg(m.value || jsonb_build_object('lessons', k.list) order by m.n)
        from pilot_private.prototype_workspaces w cross join lateral jsonb_array_elements(w.content->'materials') with ordinality m(value, n)
        cross join lateral (select jsonb_agg(i.id order by i.n) as list from jsonb_array_elements_text(m.value->'lessons') with ordinality i(id, n) where i.id in (select c.id from curator_lessons c)) k
        where w.teacher_id = desk and k.list is not null), '[]'::jsonb)
      else '[]'::jsonb end,
    'events', coalesce((select content->'events' from pilot_private.prototype_workspaces where teacher_id = desk and teacher), '[]'::jsonb),
    'lessons', case when teacher then coalesce((select content->'lessons' from pilot_private.prototype_workspaces where teacher_id = desk), '{}'::jsonb)
      when staff then coalesce((select jsonb_object_agg(l.key, l.value) from pilot_private.prototype_workspaces w cross join lateral jsonb_each(w.content->'lessons') l
        where w.teacher_id = desk and l.key in (select c.id from curator_lessons c)), '{}'::jsonb)
      else coalesce((select jsonb_object_agg(l.a->>'id', l.public)
        from student_lessons l where l.state = 'open' and (p_have->>(l.a->>'id')) is distinct from l.hash), '{}'::jsonb) end,
    'classes', coalesce((select jsonb_agg(v.c || jsonb_build_object(
      'curator', (select jsonb_build_object('id', g.user_id, 'name', coalesce(p.display_name, ''), 'email', case when staff then g.email else '' end)
        from pilot_private.group_curators g left join public.pilot_profiles p on p.user_id = g.user_id
        where g.teacher_id = v.teacher_id and g.class_id = v.class_id),
      'students', case when staff then coalesce((select jsonb_agg(r.student_id)
        from pilot_private.prototype_roster r where r.teacher_id = v.teacher_id and r.class_id = v.class_id), '[]'::jsonb)
        else jsonb_build_array(actor) end,
      'lessons', case when staff then v.c->'lessons' else coalesce((select jsonb_agg(jsonb_build_object(
          'id', l.a->'id',
          'open', l.state = 'open',
          'locked', l.state = 'locked',
          'mode', coalesce(l.a->'mode', to_jsonb(case when l.a->'open' = 'true'::jsonb then 'open' else 'closed' end)),
          'passed', l.a->'passed',
          'title', l.title,
          'extra', coalesce(l.a->'extra'->(actor::text), '0'::jsonb),
          'final', pilot_private.prototype_final(l.teacher_id, l.content, l.class_id, l.a->>'id', actor)
        ) order by l.n)
        from student_lessons l where l.teacher_id = v.teacher_id and l.class_id = v.class_id), '[]'::jsonb) end))
      from visible_classes v), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', u.id,
      'name', coalesce(p.display_name, left(nullif(btrim(u.raw_user_meta_data->>'display_name'), ''), 80), 'Ученик'),
      'role', case when exists (select 1 from pilot_private.teachers t where t.user_id = u.id) then 'teacher'
        when exists (select 1 from pilot_private.curators t where t.user_id = u.id) then 'curator' else 'student' end,
      'email', case when u.id = actor or teacher then u.email else '' end))
      from people i join auth.users u on u.id = i.id left join public.pilot_profiles p on p.user_id = u.id), '[]'::jsonb),
    'answers', coalesce((select jsonb_object_agg(concat_ws('|', s.student_id,s.class_id,s.exercise_id), s.answer)
      from pilot_private.prototype_responses s join visible_classes v using(teacher_id,class_id)
      where (staff or s.student_id = actor) and (not staff or s.teacher_id = desk)   -- staff: only their workspace is read, not everybody's answers
        -- A final test is always sent: it decides where the student is now.
        and (s.answer->'final' = 'true'::jsonb or not exists (select 1 from cold_responses c where c.teacher_id = s.teacher_id and c.class_id = s.class_id
          and c.student_id = s.student_id and c.exercise_id = s.exercise_id))), '{}'::jsonb),
    'comments', coalesce((select jsonb_object_agg(concat_ws('|', s.student_id,s.class_id,s.exercise_id), s.comment)
      from pilot_private.prototype_responses s join visible_classes v using(teacher_id,class_id)
      where s.comment is not null and (staff or s.student_id = actor) and (not staff or s.teacher_id = desk)
        and not exists (select 1 from cold_responses c where c.teacher_id = s.teacher_id and c.class_id = s.class_id
          and c.student_id = s.student_id and c.exercise_id = s.exercise_id)), '{}'::jsonb),
    'lessonCompletions', coalesce((select jsonb_object_agg(concat_ws('|', s.student_id,s.class_id,s.lesson_id),
      jsonb_build_object('at',(extract(epoch from s.finished_at)*1000)::bigint))
      from pilot_private.prototype_completions s join visible_classes v using(teacher_id,class_id)
      where (staff or s.student_id = actor) and (not staff or s.teacher_id = desk)), '{}'::jsonb),
    'coldLessons', coalesce((select jsonb_agg(concat_ws('|', class_id, lesson_id)) from cold), '[]'::jsonb),
    'lessonSummary', coalesce((select jsonb_object_agg(k, jsonb_build_object('done', done, 'wait', wait)) from (
      select concat_ws('|', student_id, class_id, lesson_id) as k,
        count(*) filter (where not hidden and (answer ? 'ok' or answer->'review' = 'true'::jsonb or answer->'done' = 'true'::jsonb)) as done,
        count(*) filter (where not (comment is not null and comment_at >= answer_at)
          and (answer->'review' = 'true'::jsonb or (answer ? 'ok' and answer->'ok' is distinct from 'true'::jsonb))) as wait
      from cold_responses group by 1) x), '{}'::jsonb),
    -- Words come from their own table (one row a word); the rest of the personal data stays in prototype_preferences.
    'personal', coalesce((select content - 'words' from pilot_private.prototype_preferences where user_id = actor), '{}'::jsonb)
      || jsonb_build_object('words', coalesce((select jsonb_agg(w.data order by (w.data->>'added')::numeric desc nulls last, w.word_id)
        from pilot_private.student_words w where w.user_id = actor), '[]'::jsonb))
  ) || case when staff or p_have is null then '{}'::jsonb else (
    select jsonb_build_object(
      'lessonsKept', coalesce(jsonb_agg(l.id) filter (where l.same), '[]'::jsonb),
      'lessonHash', coalesce(jsonb_object_agg(l.id, l.hash) filter (where not l.same), '{}'::jsonb))
    from (select distinct on (x.a->>'id') x.a->>'id' as id, x.hash, (p_have->>(x.a->>'id')) is not distinct from x.hash as same
      from student_lessons x where x.state = 'open' order by x.a->>'id') l) end
  into result;
  return result || jsonb_build_object('actor', actor);
end;
$function$;
revoke all on function pilot_private.state_for(jsonb) from public, anon, authenticated;

create or replace function public.prototype_state()
returns jsonb language sql security definer set search_path to '' as $$ select pilot_private.state_for(null) $$;

create or replace function public.prototype_state_lean(p_have jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  have jsonb := case when jsonb_typeof(p_have) = 'object' then p_have else '{}'::jsonb end;
  s jsonb := pilot_private.state_for(have);
  sent jsonb; kept jsonb; hashes jsonb;
begin
  if s ? 'lessonHash' then return s; end if;   -- a student: done above
  -- Staff see lessons with the answers, those have no kept md5: compare here, as before.
  select coalesce(jsonb_object_agg(x.key, x.value) filter (where not x.same), '{}'::jsonb),
         coalesce(jsonb_agg(x.key) filter (where x.same), '[]'::jsonb),
         coalesce(jsonb_object_agg(x.key, x.h) filter (where not x.same), '{}'::jsonb)
    into sent, kept, hashes
  from (select l.key, l.value, md5(l.value::text) as h, coalesce(have->>l.key = md5(l.value::text), false) as same
        from jsonb_each(case when jsonb_typeof(s->'lessons') = 'object' then s->'lessons' else '{}'::jsonb end) l) x;
  return s || jsonb_build_object('lessons', sent, 'lessonsKept', kept, 'lessonHash', hashes);
end;
$$;
revoke all on function public.prototype_state(), public.prototype_state_lean(jsonb) from public, anon;
grant execute on function public.prototype_state(), public.prototype_state_lean(jsonb) to authenticated;

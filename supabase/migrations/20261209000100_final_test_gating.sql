-- Final test and lesson gating.
--
-- Written on 2026-12-09; applied to level-line-pilot on 2026-12-09.
--
-- What it adds:
--   * A lesson may hold one "final test" (a `test` exercise marked final in the lesson editor).
--     Its key in workspace.keys carries { final: true, pass: <correct answers needed>, tries: <attempts> }.
--   * A student may take the final test up to `tries` times (+ extra attempts the teacher grants);
--     the best attempt counts. Answers are only shown once the test is passed or attempts run out.
--   * Each lesson of a class has a mode: 'closed' | 'open' | 'auto'.
--     'auto' opens the lesson for a student once the previous lesson of the class is passed:
--     the final test reached the pass mark, or (no final test) the lesson was completed,
--     or the teacher marked the previous lesson passed for the class.
--     Old classes have no `mode`: `open: true` means 'open', anything else 'closed'.
--   * The teacher can open a lesson for one student (`allow`: [student ids])
--     and grant extra attempts (`extra`: { student id: n }). Both live in the workspace JSON,
--     saved by prototype_save, so no new tables are needed.
--
-- Access is decided here, in the database: a student cannot open a locked lesson by URL
-- or submit to it by calling the API directly.

-- 1. Answer checking, shared by ordinary exercises and the final test ----------------------------

-- Is the answer shaped the way the rules expect? (moved out of prototype_submit unchanged)
create or replace function pilot_private.prototype_answer_shape_ok(marking jsonb, p_value jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select not exists (
    select 1 from jsonb_array_elements(marking->'rules') with ordinality as q(rule,n)
    where case rule->>'mode'
      when 'set' then coalesce(jsonb_typeof(p_value #> array[rule->>'field',(n-1)::text]), 'null') not in ('array','null')
      when 'sequence' then coalesce(jsonb_typeof(p_value #> array[rule->>'field',(n-1)::text]), 'null') not in ('array','null')
      when 'text' then coalesce(jsonb_typeof(p_value #> array[rule->>'field',(n-1)::text]), 'null') not in ('string','null')
      when 'any' then coalesce(jsonb_typeof(p_value #> array[rule->>'field',(n-1)::text]), 'null') not in ('string','null')
      else coalesce(jsonb_typeof(p_value #> array[rule->>'field',(n-1)::text]), 'null') not in ('boolean','number','null')
      end);
$function$;

-- One true/false per rule (moved out of prototype_submit unchanged).
create or replace function pilot_private.prototype_mark(marking jsonb, p_value jsonb)
returns jsonb
language sql
immutable
set search_path to ''
as $function$
  select coalesce(jsonb_agg(coalesce(case rule->>'mode'
    when 'text' then exists(select 1 from jsonb_array_elements_text(rule->'expected') e
      where pilot_private.prototype_normalize(p_value #>> array[rule->>'field', (n-1)::text])=e)
    when 'any' then length(pilot_private.prototype_normalize(p_value #>> array[rule->>'field',(n-1)::text]))>0
    when 'set' then (p_value #> array[rule->>'field',(n-1)::text]) @> (rule->'expected')
      and (rule->'expected') @> (p_value #> array[rule->>'field',(n-1)::text])
    when 'member' then (rule->'expected') @> jsonb_build_array(p_value #> array[rule->>'field',(n-1)::text])
    when 'sequence' then exists (
      select 1 from jsonb_array_elements_text(rule->'expected') e
      where e = pilot_private.prototype_normalize((
        select string_agg(rule->'pool'->>(i.value::integer),rule->>'separator' order by i.n)
        from jsonb_array_elements_text(case
          when jsonb_typeof(p_value #> array[rule->>'field',(n-1)::text])='array'
          then p_value #> array[rule->>'field',(n-1)::text] else '[]'::jsonb end)
          with ordinality i(value,n)
        where i.value ~ '^[0-9]{1,5}$'
      )))
    else (p_value #> array[rule->>'field',(n-1)::text])=(rule->'expected')
    end, false) order by n),'[]'::jsonb)
  from jsonb_array_elements(marking->'rules') with ordinality as t(rule,n);
$function$;

-- A whole number from a JSON value, or null.
create or replace function pilot_private.prototype_int(p jsonb)
returns integer
language sql
immutable
set search_path to ''
as $function$
  select case when jsonb_typeof(p) = 'number' then round((p #>> '{}')::numeric)::integer end;
$function$;

-- 2. Final test status of one student in one lesson -----------------------------------------------
-- Returns null when the lesson has no final test, otherwise
-- { exercise, total, pass, tries, used, best, passed }.
create or replace function pilot_private.prototype_final(p_teacher uuid, p_content jsonb, p_class text, p_lesson text, p_student uuid)
returns jsonb
language sql
stable
set search_path to ''
as $function$
  with final as (
    select k.key as exercise_id, k.value as marking, jsonb_array_length(coalesce(k.value->'rules','[]'::jsonb)) as total
    from jsonb_each(case when jsonb_typeof(p_content->'keys'->p_lesson) = 'object' then p_content->'keys'->p_lesson else '{}'::jsonb end) k
    where k.value->'final' = 'true'::jsonb
    order by k.key
    limit 1
  ),
  entry as (
    select a
    from jsonb_array_elements(case when jsonb_typeof(p_content->'classes') = 'array' then p_content->'classes' else '[]'::jsonb end) c
    cross join lateral jsonb_array_elements(case when jsonb_typeof(c->'lessons') = 'array' then c->'lessons' else '[]'::jsonb end) a
    where c->>'id' = p_class and a->>'id' = p_lesson
    limit 1
  ),
  numbers as (
    select f.exercise_id, f.total,
      least(greatest(coalesce(pilot_private.prototype_int(f.marking->'pass'), ceil(f.total * 0.7)::integer), 1), greatest(f.total, 1)) as pass,
      least(greatest(coalesce(pilot_private.prototype_int(f.marking->'tries'), 3), 1), 5)
        + greatest(coalesce((select pilot_private.prototype_int(e.a->'extra'->(p_student::text)) from entry e), 0), 0) as tries,
      r.answer
    from final f
    left join pilot_private.prototype_responses r
      on r.teacher_id = p_teacher and r.class_id = p_class and r.exercise_id = f.exercise_id and r.student_id = p_student
  )
  select jsonb_build_object(
    'exercise', exercise_id, 'total', total, 'pass', pass, 'tries', tries,
    'used', coalesce(jsonb_array_length(case when jsonb_typeof(answer->'attempts') = 'array' then answer->'attempts' else '[]'::jsonb end), 0),
    'best', coalesce(pilot_private.prototype_int(answer->'best'), 0),
    'passed', coalesce(pilot_private.prototype_int(answer->'best'), 0) >= pass)
  from numbers;
$function$;

-- 3. Lesson access -----------------------------------------------------------------------------------

-- Has the student passed this lesson of the class? (used for the lesson that follows it)
create or replace function pilot_private.prototype_lesson_passed(p_teacher uuid, p_content jsonb, p_class text, p_entry jsonb, p_student uuid)
returns boolean
language plpgsql
stable
set search_path to ''
as $function$
declare
  final jsonb;
begin
  -- The teacher marked the lesson passed for the whole class.
  if p_entry->'passed' is not null and p_entry->'passed' <> 'null'::jsonb and p_entry->'passed' <> 'false'::jsonb then
    return true;
  end if;
  final := pilot_private.prototype_final(p_teacher, p_content, p_class, p_entry->>'id', p_student);
  if final is not null then
    return (final->'passed') = 'true'::jsonb;
  end if;
  return exists (select 1 from pilot_private.prototype_completions c
    where c.teacher_id = p_teacher and c.class_id = p_class and c.lesson_id = p_entry->>'id' and c.student_id = p_student);
end;
$function$;

-- 'open' | 'locked' (waits for the previous lesson) | 'closed'
create or replace function pilot_private.prototype_lesson_state(p_teacher uuid, p_content jsonb, p_class text, p_lesson text, p_student uuid)
returns text
language plpgsql
stable
set search_path to ''
as $function$
declare
  entry jsonb;
  pos bigint;
  previous jsonb;
  mode text;
begin
  select x.a, x.n into entry, pos
  from jsonb_array_elements(case when jsonb_typeof(p_content->'classes') = 'array' then p_content->'classes' else '[]'::jsonb end) c
  cross join lateral jsonb_array_elements(case when jsonb_typeof(c->'lessons') = 'array' then c->'lessons' else '[]'::jsonb end) with ordinality as x(a, n)
  where c->>'id' = p_class and x.a->>'id' = p_lesson
  limit 1;
  if entry is null then return 'closed'; end if;
  -- The teacher opened this lesson for this one student, whatever its mode.
  if jsonb_typeof(entry->'allow') = 'array' and entry->'allow' ? p_student::text then return 'open'; end if;
  mode := coalesce(entry->>'mode', case when entry->'open' = 'true'::jsonb then 'open' else 'closed' end);
  if mode = 'open' then return 'open'; end if;
  if mode <> 'auto' then return 'closed'; end if;
  -- The lesson it waits for: the nearest earlier lesson that is not closed for this student. Students cannot
  -- see or pass a closed lesson, so it must not hold back the lessons after it.
  select x.a into previous
  from jsonb_array_elements(p_content->'classes') c
  cross join lateral jsonb_array_elements(case when jsonb_typeof(c->'lessons') = 'array' then c->'lessons' else '[]'::jsonb end) with ordinality as x(a, n)
  where c->>'id' = p_class and x.n < pos
    and (
      (jsonb_typeof(x.a->'allow') = 'array' and x.a->'allow' ? p_student::text)
      or coalesce(x.a->>'mode', case when x.a->'open' = 'true'::jsonb then 'open' else 'closed' end) in ('open', 'auto')
    )
  order by x.n desc
  limit 1;
  if previous is null then return 'open'; end if;  -- nothing before it that the student can see
  if pilot_private.prototype_lesson_passed(p_teacher, p_content, p_class, previous, p_student) then return 'open'; end if;
  return 'locked';
end;
$function$;

-- Every student action on a lesson goes through this check (submit, finish, final test).
create or replace function pilot_private.prototype_assignment(p_class text, p_lesson text)
returns table(teacher_id uuid, content jsonb)
language sql
stable security definer
set search_path to ''
as $function$
  select w.teacher_id, w.content
  from pilot_private.prototype_workspaces w
  join pilot_private.prototype_roster r on r.teacher_id = w.teacher_id and r.class_id = p_class and r.student_id = auth.uid()
  where pilot_private.prototype_lesson_state(w.teacher_id, w.content, p_class, p_lesson, auth.uid()) = 'open';
$function$;

-- 4. Ordinary exercises: unchanged, except the final test can only be taken through prototype_final_submit
create or replace function public.prototype_submit(p_class text, p_lesson text, p_exercise text, p_value jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  actor uuid := auth.uid();
  assignment record;
  marking jsonb;
  submitted jsonb;
  results jsonb;
begin
  select * into assignment from pilot_private.prototype_assignment(p_class,p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|',actor,assignment.teacher_id,p_class,p_lesson),0));
  select r.answer into submitted from pilot_private.prototype_responses r
    where r.teacher_id=assignment.teacher_id and r.class_id=p_class and r.exercise_id=p_exercise and r.student_id=actor;
  if found then return submitted; end if;
  if exists(select 1 from pilot_private.prototype_completions c where c.teacher_id=assignment.teacher_id
      and c.class_id=p_class and c.lesson_id=p_lesson and c.student_id=actor) then
    raise exception 'Lesson already completed' using errcode='23514';
  end if;
  marking := assignment.content->'keys'->p_lesson->p_exercise;
  if marking is null or jsonb_typeof(p_value) is distinct from 'object'
    or octet_length(p_value::text)>9500000 then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  if marking->'final' = 'true'::jsonb then
    raise exception 'Use the final test submission' using errcode='22023';
  end if;
  if marking->>'kind'='auto' and not pilot_private.prototype_answer_shape_ok(marking, p_value) then
    raise exception 'Invalid answer format' using errcode='22023';
  end if;
  if marking->>'kind'='game' and (jsonb_typeof(p_value->'score') is distinct from 'number'
    or jsonb_typeof(p_value->'total') is distinct from 'number') then
    raise exception 'Invalid game result' using errcode='22023';
  end if;
  submitted := jsonb_build_object('v',p_value,'at',pilot_private.prototype_now());
  if marking->>'kind'='review' then
    if nullif(btrim(p_value->>(marking->>'field')),'') is null then
      raise exception 'Enter an answer' using errcode='22023';
    end if;
    if marking->>'field'='audio' and ((p_value->>'audio') !~ '^data:audio/[a-zA-Z0-9.+-]+(;[a-zA-Z0-9=.+-]+)*;base64,[A-Za-z0-9+/=]+$' and (p_value->>'audio') !~ ('^storage:answers/' || actor::text || '/[A-Za-z0-9_-]{8,80}\.[a-z0-9]{2,5}$'))
      or marking->>'field'='img' and ((p_value->>'img') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' and (p_value->>'img') !~ ('^storage:answers/' || actor::text || '/[A-Za-z0-9_-]{8,80}\.[a-z0-9]{2,5}$')) then
      raise exception 'Invalid media answer' using errcode='22023';
    end if;
    submitted := submitted || '{"review":true}'::jsonb;
  elsif marking->>'kind'='game' then
    submitted := submitted || jsonb_build_object('done',true,'score',p_value->'score','total',p_value->'total');
  else
    results := pilot_private.prototype_mark(marking, p_value);
    submitted := submitted || jsonb_build_object('items',results,'tries',1,
      'ok',jsonb_array_length(results)>0 and not results @> '[false]'::jsonb);
  end if;
  insert into pilot_private.prototype_responses (teacher_id,class_id,exercise_id,student_id,answer)
    values (assignment.teacher_id,p_class,p_exercise,actor,submitted);
  return submitted;
end;
$function$;

-- 5. Final test: one more attempt -------------------------------------------------------------------
-- Stored answer: { final, v (last attempt), at, attempts: [{score,total,at}], best, total, score,
--   tries (used), passed, ok (= passed), finished, items (only once finished) }.
create or replace function public.prototype_final_submit(p_class text, p_lesson text, p_exercise text, p_value jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  actor uuid := auth.uid();
  assignment record;
  marking jsonb;
  info jsonb;
  previous jsonb;
  results jsonb;
  score integer;
  total integer;
  best integer;
  used integer;
  pass integer;
  allowed integer;
  passed boolean;
  finished boolean;
  stamp bigint := pilot_private.prototype_now();
  stored jsonb;
begin
  select * into assignment from pilot_private.prototype_assignment(p_class,p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|',actor,assignment.teacher_id,p_class,p_lesson),0));
  marking := assignment.content->'keys'->p_lesson->p_exercise;
  if marking is null or marking->'final' is distinct from 'true'::jsonb or marking->>'kind' is distinct from 'auto'
    or jsonb_typeof(p_value) is distinct from 'object' or octet_length(p_value::text) > 200000 then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  if not pilot_private.prototype_answer_shape_ok(marking, p_value) then
    raise exception 'Invalid answer format' using errcode='22023';
  end if;
  info := pilot_private.prototype_final(assignment.teacher_id, assignment.content, p_class, p_lesson, actor);
  if info is null or info->>'exercise' is distinct from p_exercise then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  pass := (info->>'pass')::integer;
  allowed := (info->>'tries')::integer;
  select r.answer into previous from pilot_private.prototype_responses r
    where r.teacher_id=assignment.teacher_id and r.class_id=p_class and r.exercise_id=p_exercise and r.student_id=actor;
  used := coalesce(jsonb_array_length(case when jsonb_typeof(previous->'attempts') = 'array' then previous->'attempts' else '[]'::jsonb end), 0);
  if coalesce(pilot_private.prototype_int(previous->'best'), 0) >= pass then
    raise exception 'Final test already passed' using errcode='23514';
  end if;
  if used >= allowed then
    raise exception 'No attempts left' using errcode='23514';
  end if;
  results := pilot_private.prototype_mark(marking, p_value);
  total := jsonb_array_length(results);
  select count(*) into score from jsonb_array_elements(results) as x(value) where x.value = 'true'::jsonb;
  best := greatest(coalesce(pilot_private.prototype_int(previous->'best'), 0), score);
  used := used + 1;
  passed := best >= pass;
  finished := passed or used >= allowed;
  stored := jsonb_build_object('final', true, 'v', p_value, 'at', stamp,
    'attempts', coalesce(case when jsonb_typeof(previous->'attempts') = 'array' then previous->'attempts' end, '[]'::jsonb)
      || jsonb_build_array(jsonb_build_object('score', score, 'total', total, 'at', stamp)),
    'best', best, 'total', total, 'score', score, 'tries', used,
    'passed', passed, 'ok', passed, 'finished', finished);
  -- Which questions were wrong is shown only when no more attempts will be taken.
  if finished then stored := stored || jsonb_build_object('items', results); end if;
  insert into pilot_private.prototype_responses (teacher_id,class_id,exercise_id,student_id,answer)
    values (assignment.teacher_id,p_class,p_exercise,actor,stored)
    on conflict (teacher_id,class_id,exercise_id,student_id) do update set answer = excluded.answer;
  return stored || jsonb_build_object('pass', pass, 'allowed', allowed);
end;
$function$;

-- 6. State: students see open lessons in full and locked ones as a title with a lock ---------------
-- Same as before except the two student branches marked "gating".
create or replace function public.prototype_state()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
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
  -- gating: every lesson a student can see, with its state for this student
  student_lessons as (
    select v.teacher_id, v.class_id, v.content, x.a, x.n,
      pilot_private.prototype_lesson_state(v.teacher_id, v.content, v.class_id, x.a->>'id', actor) as state
    from visible_classes v
    cross join lateral jsonb_array_elements(v.c->'lessons') with ordinality as x(a, n)
    where not teacher and v.content->'publicLessons' ? (x.a->>'id')
  ),
  people as (
    select actor as id
    union select distinct teacher_id from visible_classes
    union select student_id from pilot_private.prototype_roster where teacher_id = actor
  ),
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
      -- gating: full lesson content only for lessons open to this student
      else coalesce((select jsonb_object_agg(l.a->>'id', l.content->'publicLessons'->(l.a->>'id'))
        from student_lessons l where l.state = 'open'), '{}'::jsonb) end,
    'classes', coalesce((select jsonb_agg(v.c || jsonb_build_object(
      'students', case when teacher then coalesce((select jsonb_agg(r.student_id)
        from pilot_private.prototype_roster r where r.teacher_id = v.teacher_id and r.class_id = v.class_id), '[]'::jsonb)
        else jsonb_build_array(actor) end,
      -- gating: students get every lesson of the class with its state (closed ones only as a title, for «Мой путь»),
      -- never the teacher's per-student lists
      'lessons', case when teacher then v.c->'lessons' else coalesce((select jsonb_agg(jsonb_build_object(
          'id', l.a->'id',
          'open', l.state = 'open',
          'locked', l.state = 'locked',
          'mode', coalesce(l.a->'mode', to_jsonb(case when l.a->'open' = 'true'::jsonb then 'open' else 'closed' end)),
          'passed', l.a->'passed',
          'title', l.content->'publicLessons'->(l.a->>'id')->'title',
          'extra', coalesce(l.a->'extra'->(actor::text), '0'::jsonb),
          'final', pilot_private.prototype_final(l.teacher_id, l.content, l.class_id, l.a->>'id', actor)
        ) order by l.n)
        from student_lessons l where l.teacher_id = v.teacher_id and l.class_id = v.class_id), '[]'::jsonb) end))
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

-- 7. Permissions: helpers stay private, students call the two public functions ---------------------
revoke all on function pilot_private.prototype_answer_shape_ok(jsonb, jsonb) from public, anon, authenticated;
revoke all on function pilot_private.prototype_mark(jsonb, jsonb) from public, anon, authenticated;
revoke all on function pilot_private.prototype_int(jsonb) from public, anon, authenticated;
revoke all on function pilot_private.prototype_final(uuid, jsonb, text, text, uuid) from public, anon, authenticated;
revoke all on function pilot_private.prototype_lesson_passed(uuid, jsonb, text, jsonb, uuid) from public, anon, authenticated;
revoke all on function pilot_private.prototype_lesson_state(uuid, jsonb, text, text, uuid) from public, anon, authenticated;
revoke all on function public.prototype_final_submit(text, text, text, jsonb) from public, anon;
grant execute on function public.prototype_final_submit(text, text, text, jsonb) to authenticated;

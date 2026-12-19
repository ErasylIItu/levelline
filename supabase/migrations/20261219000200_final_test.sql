-- Stage 2 (2026-12-19): the final test can be taken any number of times.
-- Tried on the test copy (tools/test-db). NOT applied to the live database yet. Goes after 20261219000100_roles.sql.
--
--   * No limit of attempts: below the pass mark the student may take the test again. The best attempt counts.
--   * After every attempt the student gets one true / false per question. The right answers are never sent.
--   * Old settings of the test ("tries") and extra attempts ("extra" of a lesson in a group) stay in the data and mean nothing.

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
  numbers as (
    select f.exercise_id, f.total,
      least(greatest(coalesce(pilot_private.prototype_int(f.marking->'pass'), ceil(f.total * 0.7)::integer), 1), greatest(f.total, 1)) as pass,
      case when r.answer->'final' = 'true'::jsonb then r.answer end as answer
    from final f
    left join pilot_private.prototype_responses r
      on r.teacher_id = p_teacher and r.class_id = p_class and r.exercise_id = f.exercise_id and r.student_id = p_student
  )
  select jsonb_build_object(
    'exercise', exercise_id, 'total', total, 'pass', pass,
    'used', coalesce(pilot_private.prototype_int(answer->'tries'), 0),
    'best', coalesce(pilot_private.prototype_int(answer->'best'), 0),
    'passed', coalesce(pilot_private.prototype_int(answer->'best'), 0) >= pass)
  from numbers;
$function$;

-- One more attempt. Stored answer: { final, v (last attempt), at, attempts: [{score,total,at}] (the last 50), best, total, score,
--   tries (how many in all), passed, ok (= passed), items (right / wrong of the last attempt) }.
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
  attempts jsonb;
  results jsonb;
  score integer;
  total integer;
  best integer;
  pass integer;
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
  if info->'passed' = 'true'::jsonb then
    raise exception 'Final test already passed' using errcode='23514';
  end if;
  pass := (info->>'pass')::integer;
  select case when r.answer->'final' = 'true'::jsonb then r.answer end into previous from pilot_private.prototype_responses r
    where r.teacher_id=assignment.teacher_id and r.class_id=p_class and r.exercise_id=p_exercise and r.student_id=actor;
  results := pilot_private.prototype_mark(marking, p_value);
  total := jsonb_array_length(results);
  select count(*) into score from jsonb_array_elements(results) as x(value) where x.value = 'true'::jsonb;
  best := greatest((info->>'best')::integer, score);
  attempts := coalesce(case when jsonb_typeof(previous->'attempts') = 'array' then previous->'attempts' end, '[]'::jsonb);
  if jsonb_array_length(attempts) >= 50 then attempts := attempts - 0; end if;
  stored := jsonb_build_object('final', true, 'v', p_value, 'at', stamp,
    'attempts', attempts || jsonb_build_array(jsonb_build_object('score', score, 'total', total, 'at', stamp)),
    'best', best, 'total', total, 'score', score, 'tries', (info->>'used')::integer + 1,
    'passed', best >= pass, 'ok', best >= pass, 'items', results);
  insert into pilot_private.prototype_responses (teacher_id,class_id,exercise_id,student_id,answer)
    values (assignment.teacher_id,p_class,p_exercise,actor,stored)
    on conflict (teacher_id,class_id,exercise_id,student_id) do update set answer = excluded.answer;
  return stored || jsonb_build_object('pass', pass);
end;
$function$;

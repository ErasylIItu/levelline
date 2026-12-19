-- «Проверить с ИИ» also sends the answer to the curator (owner's decision, 2026-12-19).
-- 1. A finished AI check of an essay or a voice answer saves it as the student's answer, marked "ai": the task counts.
-- 2. A later AI check of the same task replaces that answer; an answer sent with the plain button stays final, as before.
-- 3. The plain button may still send after an AI check (for example the edited text when no checks are left).
-- Only prototype_ai_begin (copy of 20261217000400), prototype_ai_finish (copy of 20261217000100) and prototype_submit
-- (copy of the live function) change, each as marked. Apply after 20261219000300_lesson_reviews.sql.

create or replace function public.prototype_ai_begin(p_id uuid, p_class text, p_lesson text, p_exercise text, p_text text, p_lang text)
 returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
  assignment record;
  c pilot_private.ai_checks;
  ai jsonb;
  ex jsonb;
  clean text := btrim(coalesce(p_text, ''));
  in_lesson integer;
  in_exercise integer;
  previous text;
  advice jsonb;
  is_voice boolean;
  sound_type text;
  sound_size bigint;
  lesson_level text;
begin
  if actor is null then raise exception 'Assignment access denied' using errcode = '42501'; end if;
  update pilot_private.ai_checks set seen_at = now() where id = p_id and student_id = actor returning * into c;
  if found then return pilot_private.ai_state(c); end if;

  select * into assignment from pilot_private.prototype_assignment(p_class, p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode = '42501'; end if;
  select x->'settings'->'ai' into ai from jsonb_array_elements(assignment.content->'classes') x where x->>'id' = p_class;
  if not exists (select 1 from pilot_private.ai_teachers t where t.teacher_id = assignment.teacher_id)
    or not exists (select 1 from pilot_private.ai_settings where enabled) then
    raise exception 'AI check is off' using errcode = '23514';
  end if;
  select e into ex from pilot_private.workspace_lessons l
    cross join lateral jsonb_array_elements(l.public->'sections') s
    cross join lateral jsonb_array_elements(s->'ex') e
    where l.teacher_id = assignment.teacher_id and l.lesson_id = p_lesson and e->>'id' = p_exercise;
  is_voice := ex->>'type' = 'voice';
  select coalesce(case when l.public->>'level' in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2') then l.public->>'level' end,
      case when ai->>'level' in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2') then ai->>'level' end, 'A1') into lesson_level
    from pilot_private.workspace_lessons l where l.teacher_id = assignment.teacher_id and l.lesson_id = p_lesson;
  if ex is null or ex->>'type' not in ('essay', 'voice') or ex->'data'->'noAi' = 'true'::jsonb
    or (case when is_voice then ai->'voice' else ai->'on' end) is distinct from 'true'::jsonb then
    raise exception 'AI check is off' using errcode = '23514';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai|' || actor::text, 0));
  -- An answer the AI check sent itself can be checked again; one sent with the plain button cannot.
  if exists (select 1 from pilot_private.prototype_responses r where r.teacher_id = assignment.teacher_id
      and r.class_id = p_class and r.exercise_id = p_exercise and r.student_id = actor and r.answer->'ai' is distinct from 'true'::jsonb)
    or exists (select 1 from pilot_private.prototype_completions d where d.teacher_id = assignment.teacher_id
      and d.class_id = p_class and d.lesson_id = p_lesson and d.student_id = actor) then
    raise exception 'AI: already sent to the teacher' using errcode = '23514';
  end if;
  if length(clean) > 8000 then raise exception 'AI: text too long' using errcode = '23514'; end if;
  if is_voice then
    -- The recording must be the student's own file, already in the closed bucket.
    if clean !~ ('^storage:answers/' || actor::text || '/[A-Za-z0-9_-]+\.[a-z0-9]{1,5}$') then
      raise exception 'AI: no recording' using errcode = '23514';
    end if;
    select o.metadata->>'mimetype' as mime, coalesce((o.metadata->>'size')::bigint, 0) as size into sound_type, sound_size
      from storage.objects o where o.bucket_id = 'answers' and o.name = substr(clean, length('storage:answers/') + 1);
    if not found or sound_type is null or sound_type not like 'audio/%' or sound_size = 0 then raise exception 'AI: no recording' using errcode = '23514'; end if;
    if sound_size > 14000000 then raise exception 'AI: text too long' using errcode = '23514'; end if;
  elsif coalesce(array_length(regexp_split_to_array(clean, '\s+'), 1), 0) < 3 then
    raise exception 'AI: text too short' using errcode = '23514';
  end if;
  if exists (select 1 from pilot_private.ai_checks k where k.student_id = actor
      and (k.state = 'queue' and k.seen_at > now() - interval '30 seconds' or k.state = 'work' and k.started_at > now() - interval '90 seconds')) then
    raise exception 'AI: one check at a time' using errcode = '23514';
  end if;
  select count(*), count(*) filter (where k.exercise_id = p_exercise) into in_lesson, in_exercise
    from pilot_private.ai_checks k where k.student_id = actor and k.teacher_id = assignment.teacher_id
      and k.class_id = p_class and k.lesson_id = p_lesson and k.state = 'done' and k.speaking = (ex->>'type' = 'voice');
  if in_lesson >= 3 then raise exception 'AI: no checks left' using errcode = '23514'; end if;
  select k.answer, k.result->'mistakes' into previous, advice from pilot_private.ai_checks k where k.student_id = actor and k.teacher_id = assignment.teacher_id
    and k.class_id = p_class and k.lesson_id = p_lesson and k.exercise_id = p_exercise and k.state = 'done'
    order by k.finished_at desc limit 1;
  if regexp_replace(previous, '\s+', ' ', 'g') = regexp_replace(clean, '\s+', ' ', 'g') then
    raise exception 'AI: nothing changed' using errcode = '23514';
  end if;
  -- Failed checks are free, but not without end.
  if (select count(*) from pilot_private.ai_checks k where k.student_id = actor and k.created_at > now() - interval '1 day') >= 40 then
    raise exception 'AI: too many today' using errcode = '23514';
  end if;

  insert into pilot_private.ai_checks (id, teacher_id, student_id, class_id, lesson_id, exercise_id, speaking, step, answer, job)
    values (p_id, assignment.teacher_id, actor, p_class, p_lesson, p_exercise, is_voice,
      -- The last check of the lesson always opens everything.
      case when in_lesson = 2 then 3 else least(3, in_exercise + 1) end, clean,
      jsonb_build_object('kind', case when is_voice then 'speaking' else 'writing' end, 'mime', sound_type, 'lang', case when p_lang in ('kk', 'ru', 'en') then p_lang else 'kk' end,
        'level', lesson_level,
        'task', left(regexp_replace(concat_ws(E'\n', ex->>'title', ex->'data'->>'prompt'), '<[^>]*>', '', 'g'), 2000),
        'lesson', left((select l.public->>'title' from pilot_private.workspace_lessons l
          where l.teacher_id = assignment.teacher_id and l.lesson_id = p_lesson), 200),
        'minWords', ex->'data'->'minWords', 'maxWords', ex->'data'->'maxWords', 'focus', left(ex->'data'->>'focus', 300),
        -- What the AI advised last time: it must not call its own corrections wrong now.
        'advice', coalesce((select jsonb_agg(jsonb_build_object('wrong', m->'wrong', 'right', m->'right'))
          from jsonb_array_elements(advice) m where m->'off' is distinct from 'true'::jsonb), '[]'::jsonb)))
    returning * into c;
  return pilot_private.ai_state(c);
end;
$$;

create or replace function public.prototype_ai_finish(p_id uuid, p_result jsonb, p_error text, p_usage jsonb) returns void
 language plpgsql security definer set search_path to '' as $$
declare
  c pilot_private.ai_checks;
begin
  update pilot_private.ai_checks set state = case when p_result is null then 'failed' else 'done' end,
    result = p_result, error = case when p_result is null then left(coalesce(p_error, 'error'), 40) end,
    usage = p_usage, finished_at = clock_timestamp()
  where id = p_id and state = 'work' returning * into c;
  if not found or p_result is null then return; end if;
  -- New: the checked answer goes to the curator, unless the lesson is already finished or the plain button sent one.
  if exists (select 1 from pilot_private.prototype_completions d where d.teacher_id = c.teacher_id
      and d.class_id = c.class_id and d.lesson_id = c.lesson_id and d.student_id = c.student_id) then return; end if;
  insert into pilot_private.prototype_responses as r (teacher_id, class_id, exercise_id, student_id, answer)
    values (c.teacher_id, c.class_id, c.exercise_id, c.student_id,
      jsonb_build_object('v', jsonb_build_object(case when c.speaking then 'audio' else 'text' end, c.answer),
        'at', pilot_private.prototype_now(), 'review', true, 'ai', true))
    on conflict (teacher_id, class_id, exercise_id, student_id) do update set answer = excluded.answer
    where r.answer->'ai' = 'true'::jsonb;
end;
$$;

CREATE OR REPLACE FUNCTION public.prototype_submit(p_class text, p_lesson text, p_exercise text, p_value jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- An answer the AI check sent may still be replaced by the plain button; any other answer is final.
  if found and submitted->'ai' is distinct from 'true'::jsonb then return submitted; end if;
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
    values (assignment.teacher_id,p_class,p_exercise,actor,submitted)
    on conflict (teacher_id,class_id,exercise_id,student_id) do update set answer=excluded.answer
    where pilot_private.prototype_responses.answer->'ai' = 'true'::jsonb;
  return submitted;
end;
$function$;

-- AI feedback for voice answers: the same attempts, queue and feedback as for essays (20261217000100_ai_essay.sql).
-- The check gets the address of the recording in the closed bucket "answers"; the Edge Function reads it with the student's own login.
-- 3 checks of essays and 3 checks of voice answers in a lesson, counted apart. In the class settings: ai.on for essays, ai.voice for voice.
-- The page of version r64 keeps working with it.

alter table pilot_private.ai_checks add column if not exists speaking boolean not null default false;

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
  if ex is null or ex->>'type' not in ('essay', 'voice') or ex->'data'->'noAi' = 'true'::jsonb
    or (case when is_voice then ai->'voice' else ai->'on' end) is distinct from 'true'::jsonb then
    raise exception 'AI check is off' using errcode = '23514';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai|' || actor::text, 0));
  if exists (select 1 from pilot_private.prototype_responses r where r.teacher_id = assignment.teacher_id
      and r.class_id = p_class and r.exercise_id = p_exercise and r.student_id = actor)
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
        'level', case when ai->>'level' in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2') then ai->>'level' else 'A1' end,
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

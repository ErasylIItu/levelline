-- Curator cabinet (decided 2026-12-20 by the owner and the client):
-- 1. Study dates of a student: start, freezes, extended access, closed. The admin sets them; the curator and the student read them.
--    The course lasts 4 months from the start plus 1 month of extra access; every frozen day moves both ends.
--    When access is over (or the admin closed it) the student can still sign in but cannot send answers.
-- 2. Rework: the curator accepts an answer or returns it «На доработку». A returned answer may be sent again,
--    even in a finished lesson; every earlier attempt with its comment and mark is kept in answer_attempts.
-- Test on the copy first: tools/test-db (node tools/test-db/roles-test.mjs).

-- 1. Study dates -----------------------------------------------------------------------------------

create table if not exists pilot_private.student_terms (
  teacher_id uuid not null,
  student_id uuid not null references auth.users(id) on delete cascade,
  term jsonb not null check (jsonb_typeof(term) = 'object' and octet_length(term::text) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, student_id)
);
alter table pilot_private.student_terms enable row level security;
revoke all on pilot_private.student_terms from public, anon, authenticated;

-- Today in Kazakhstan (the course works by the Almaty calendar).
create or replace function pilot_private.kz_today() returns date
language sql stable set search_path to '' as $$ select (now() at time zone 'Asia/Almaty')::date; $$;

-- The last day of access (exclusive) for a term: start + 5 months + frozen days, or the admin's own date.
create or replace function pilot_private.term_until(t jsonb) returns date
language plpgsql immutable set search_path to '' as $$
declare
  frozen integer := 0;
  f jsonb;
begin
  if t is null or nullif(t->>'start', '') is null then return null; end if;
  if nullif(t->>'until', '') is not null then return (t->>'until')::date; end if;
  for f in select * from jsonb_array_elements(coalesce(t->'freezes', '[]'::jsonb)) loop
    if nullif(f->>'from', '') is not null and nullif(f->>'to', '') is not null and (f->>'to')::date > (f->>'from')::date then
      frozen := frozen + ((f->>'to')::date - (f->>'from')::date);
    end if;
  end loop;
  return ((t->>'start')::date + interval '5 months')::date + frozen;
end;
$$;

-- May the student still send answers to this workspace? No dates = open (older students).
create or replace function pilot_private.term_open(p_teacher uuid, p_student uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select not coalesce((s.term->>'closed')::boolean, false)
      and coalesce(pilot_private.kz_today() < pilot_private.term_until(s.term), true)
    from pilot_private.student_terms s where s.teacher_id = p_teacher and s.student_id = p_student), true);
$$;

-- Dates for the reader: an admin gets all students of the workspace, a curator those of their groups, a student their own.
create or replace function public.prototype_terms() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
  desk uuid := pilot_private.desk_of(actor);
begin
  if actor is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if desk is not null then
    return coalesce((select jsonb_object_agg(s.student_id, s.term) from pilot_private.student_terms s where s.teacher_id = desk), '{}'::jsonb);
  end if;
  return coalesce((select jsonb_object_agg(s.student_id, s.term) from pilot_private.student_terms s
    where s.student_id = actor
       or exists (select 1 from pilot_private.group_curators g join pilot_private.prototype_roster r
           on r.teacher_id = g.teacher_id and r.class_id = g.class_id
         where g.user_id = actor and g.teacher_id = s.teacher_id and r.student_id = s.student_id)), '{}'::jsonb);
end;
$$;

-- Only an admin sets dates, and only for a student of one of their groups. null removes them.
create or replace function public.prototype_term_save(p_student uuid, p_term jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  desk uuid := pilot_private.desk_of(auth.uid());
  f jsonb;
begin
  if desk is null then raise exception 'Admin access required' using errcode = '42501'; end if;
  if not exists (select 1 from pilot_private.prototype_roster r where r.teacher_id = desk and r.student_id = p_student) then
    raise exception 'Student not found' using errcode = '42501';
  end if;
  if p_term is null or p_term = 'null'::jsonb then
    delete from pilot_private.student_terms where teacher_id = desk and student_id = p_student;
    perform pilot_private.bump_sync(array[p_student]);
    return null;
  end if;
  if jsonb_typeof(p_term) <> 'object' or octet_length(p_term::text) > 4000
    or coalesce(p_term->>'start', '') !~ '^\d{4}-\d{2}-\d{2}$'
    or coalesce(p_term->>'until', '') !~ '^(\d{4}-\d{2}-\d{2})?$'
    or jsonb_typeof(coalesce(p_term->'freezes', '[]'::jsonb)) <> 'array'
    or jsonb_array_length(coalesce(p_term->'freezes', '[]'::jsonb)) > 20 then
    raise exception 'Invalid dates' using errcode = '22023';
  end if;
  for f in select * from jsonb_array_elements(coalesce(p_term->'freezes', '[]'::jsonb)) loop
    if coalesce(f->>'from', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(f->>'to', '') !~ '^\d{4}-\d{2}-\d{2}$'
      or (f->>'to')::date <= (f->>'from')::date then
      raise exception 'Invalid freeze' using errcode = '22023';
    end if;
  end loop;
  perform (p_term->>'start')::date, nullif(p_term->>'until', '')::date;
  insert into pilot_private.student_terms (teacher_id, student_id, term) values (desk, p_student, p_term)
    on conflict (teacher_id, student_id) do update set term = excluded.term, updated_at = now();
  perform pilot_private.bump_sync(array[p_student] || pilot_private.staff_of(desk, null));
  return p_term;
end;
$$;

-- 2. Attempts and rework ---------------------------------------------------------------------------

create table if not exists pilot_private.answer_attempts (
  teacher_id uuid not null,
  class_id text not null,
  exercise_id text not null,
  student_id uuid not null references auth.users(id) on delete cascade,
  n integer not null,
  answer jsonb not null,
  comment jsonb,
  returned_at timestamptz not null default now(),
  primary key (teacher_id, class_id, exercise_id, student_id, n)
);
alter table pilot_private.answer_attempts enable row level security;
revoke all on pilot_private.answer_attempts from public, anon, authenticated;

-- The curator's review: text, mark and now a verdict. 'ok' = accepted, 'redo' = back to the student (text needed).
drop function if exists public.prototype_comment(text, text, uuid, text, integer);
create or replace function public.prototype_comment(p_class text, p_exercise text, p_student uuid, p_text text,
  p_mark integer default null, p_verdict text default null) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare
  teacher uuid := pilot_private.staff_desk(p_class);
  body text := coalesce(btrim(p_text), '');
  entry jsonb;
  row_answer jsonb;
  row_comment jsonb;
begin
  if teacher is null then raise exception 'Teacher access required' using errcode = '42501'; end if;
  if length(body) > 4000 or p_mark not between 1 and 5 or p_verdict is not null and p_verdict not in ('ok', 'redo') then
    raise exception 'Invalid comment' using errcode = '22023';
  end if;
  select r.answer, r.comment into row_answer, row_comment from pilot_private.prototype_responses r
    where r.teacher_id = teacher and r.class_id = p_class and r.exercise_id = p_exercise and r.student_id = p_student for update;
  if not found then raise exception 'Response not found' using errcode = '42501'; end if;
  if p_verdict = 'redo' and (body = '' or row_answer->'review' is distinct from 'true'::jsonb) then
    raise exception 'Write what to fix' using errcode = '22023';
  end if;
  entry := case when body = '' and p_mark is null and p_verdict is null then null
    else jsonb_build_object('text', body, 'at', pilot_private.prototype_now(), 'by', auth.uid())
      || case when p_mark is null then '{}'::jsonb else jsonb_build_object('mark', p_mark) end
      || case when p_verdict is null then '{}'::jsonb else jsonb_build_object('verdict', p_verdict) end end;
  if p_verdict = 'redo' then
    insert into pilot_private.answer_attempts (teacher_id, class_id, exercise_id, student_id, n, answer, comment)
      values (teacher, p_class, p_exercise, p_student, coalesce((row_answer->>'n')::integer, 1), row_answer - 'redo', entry)
      on conflict (teacher_id, class_id, exercise_id, student_id, n) do update set answer = excluded.answer, comment = excluded.comment, returned_at = now();
    row_answer := row_answer || '{"redo":true}'::jsonb;
  elsif row_answer ? 'redo' then
    row_answer := row_answer - 'redo';   -- the curator changed their mind: accepted after all
  end if;
  update pilot_private.prototype_responses set comment = entry, answer = row_answer
    where teacher_id = teacher and class_id = p_class and exercise_id = p_exercise and student_id = p_student;
  perform pilot_private.bump_sync(array[p_student]);
  return entry;
end;
$function$;
revoke all on function public.prototype_comment(text, text, uuid, text, integer, text) from public, anon;
grant execute on function public.prototype_comment(text, text, uuid, text, integer, text) to authenticated;

-- Earlier attempts of one answer: for the staff of the group and for the student.
create or replace function public.prototype_attempts(p_class text, p_exercise text, p_student uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare teacher uuid := pilot_private.staff_desk(p_class);
begin
  if teacher is null and p_student = auth.uid() then
    select r.teacher_id into teacher from pilot_private.prototype_roster r where r.class_id = p_class and r.student_id = p_student limit 1;
  end if;
  if teacher is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('n', a.n, 'answer', a.answer, 'comment', a.comment) order by a.n)
    from pilot_private.answer_attempts a where a.teacher_id = teacher and a.class_id = p_class
      and a.exercise_id = p_exercise and a.student_id = p_student), '[]'::jsonb);
end;
$$;
revoke all on function public.prototype_attempts(text, text, uuid), public.prototype_terms(), public.prototype_term_save(uuid, jsonb) from public, anon;
grant execute on function public.prototype_attempts(text, text, uuid), public.prototype_terms(), public.prototype_term_save(uuid, jsonb) to authenticated;
revoke all on function pilot_private.term_open(uuid, uuid), pilot_private.term_until(jsonb), pilot_private.kz_today() from public, anon, authenticated;

-- Sending an answer (copy of 20261219000400_ai_sends.sql) plus: a returned answer may be sent again,
-- even when the lesson is finished; the new one is attempt n+1 and waits for a new review; closed access refuses.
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
  again boolean := false;
  attempt integer := 1;
begin
  select * into assignment from pilot_private.prototype_assignment(p_class,p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode='42501'; end if;
  if not pilot_private.term_open(assignment.teacher_id, actor) then
    raise exception 'Access to the course is closed' using errcode='42501';
  end if;
  if not pilot_private.device_ok() then   -- 20261221000050_two_devices.sql
    raise exception 'Signed in on another device' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|',actor,assignment.teacher_id,p_class,p_lesson),0));
  select r.answer into submitted from pilot_private.prototype_responses r
    where r.teacher_id=assignment.teacher_id and r.class_id=p_class and r.exercise_id=p_exercise and r.student_id=actor;
  if found then
    again := coalesce(submitted->'redo' = 'true'::jsonb, false);
    attempt := coalesce((submitted->>'n')::integer, 1) + case when again then 1 else 0 end;
    -- An answer the AI check sent may still be replaced by the plain button, a returned one by the new attempt; any other is final.
    if not again and submitted->'ai' is distinct from 'true'::jsonb then return submitted; end if;
  end if;
  if not again and exists(select 1 from pilot_private.prototype_completions c where c.teacher_id=assignment.teacher_id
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
  if attempt > 1 then submitted := submitted || jsonb_build_object('n', attempt); end if;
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
    on conflict (teacher_id,class_id,exercise_id,student_id) do update set answer=excluded.answer,
      comment = case when pilot_private.prototype_responses.answer->'redo' = 'true'::jsonb then null else pilot_private.prototype_responses.comment end
    where pilot_private.prototype_responses.answer->'ai' = 'true'::jsonb or pilot_private.prototype_responses.answer->'redo' = 'true'::jsonb;
  if again then perform pilot_private.bump_sync(pilot_private.staff_of(assignment.teacher_id, p_class)); end if;
  return submitted;
end;
$function$;

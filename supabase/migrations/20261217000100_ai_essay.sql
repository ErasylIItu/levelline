-- AI feedback for essays: attempts, the queue for Gemini, and the saved feedback.
--
-- The page never talks to Gemini. It calls the Edge Function ai-essay, and that function:
--   1. prototype_ai_begin  with the student's own login: may this student check this essay now? puts it in the queue
--   2. prototype_ai_take   with the server's key: is there a free place this minute? if yes, gives the work
--   3. asks Gemini once, then prototype_ai_finish saves the feedback (or prototype_ai_again: one repeat after "overloaded")
-- The page follows the check with prototype_ai_look. Only a finished check costs an attempt: 3 in a lesson.
-- What the student may not see yet (the right versions, the corrected text) is removed here, not in the browser.
-- Works with every version of the site: nothing that exists is changed.

-- Who may spend the key. Anyone can register as a teacher, so a teacher must be added here by hand.
create table if not exists pilot_private.ai_teachers (
  teacher_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
-- One row. Free tier of Gemini 3.5 Flash-Lite: 15 a minute, 500 a day; a little is kept in reserve.
create table if not exists pilot_private.ai_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  per_minute integer not null default 14,
  per_day integer not null default 480
);
insert into pilot_private.ai_settings default values on conflict do nothing;

create table if not exists pilot_private.ai_checks (
  id uuid primary key,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  class_id text not null,
  lesson_id text not null,
  exercise_id text not null,
  step integer not null check (step between 1 and 3),   -- 1: hints, 2: right versions, 3: the corrected text too
  state text not null default 'queue' check (state in ('queue', 'work', 'done', 'failed')),
  job jsonb not null,            -- level, task, target words, language: what Gemini is told
  answer text not null,
  result jsonb,
  error text,
  sent integer not null default 0,
  usage jsonb,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),        -- the page is still waiting
  not_before timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index if not exists ai_checks_student_idx on pilot_private.ai_checks (student_id, class_id, lesson_id);
create index if not exists ai_checks_teacher_idx on pilot_private.ai_checks (teacher_id, class_id, lesson_id);
create index if not exists ai_checks_queue_idx on pilot_private.ai_checks (created_at) where state = 'queue';
-- Every request to Gemini, repeats too.
create table if not exists pilot_private.ai_sends (at timestamptz not null default clock_timestamp());
create index if not exists ai_sends_at_idx on pilot_private.ai_sends (at);

alter table pilot_private.ai_teachers enable row level security;
alter table pilot_private.ai_settings enable row level security;
alter table pilot_private.ai_checks enable row level security;
alter table pilot_private.ai_sends enable row level security;
revoke all on pilot_private.ai_teachers, pilot_private.ai_settings, pilot_private.ai_checks, pilot_private.ai_sends
  from public, anon, authenticated;

-- The owner of the school (entonistiv). On a database without this account nothing is added.
insert into pilot_private.ai_teachers (teacher_id)
  select id from auth.users where id = '7a33a8cd-f0c6-4639-9fb4-056f6dab5c46' on conflict do nothing;

-- What the student sees of a feedback.
create or replace function pilot_private.ai_view(p_result jsonb, p_step integer) returns jsonb
 language sql immutable set search_path to '' as $$
  select case when p_result is null then null else
    (case when p_step < 3 then p_result - 'improved' else p_result end)
    || jsonb_build_object('step', p_step, 'mistakes', coalesce((
      select jsonb_agg(case when p_step = 1 then m - 'right' - 'why' else m - 'hint' end order by n)
      from jsonb_array_elements(p_result->'mistakes') with ordinality t(m, n)
      where m->'off' is distinct from 'true'::jsonb), '[]'::jsonb)) end;
$$;

create or replace function pilot_private.ai_state(c pilot_private.ai_checks) returns jsonb
 language plpgsql stable security definer set search_path to '' as $$
declare
  s record;
  place integer;
  used integer;
  free_at timestamptz;
begin
  if c.state = 'done' then
    return jsonb_build_object('id', c.id, 'state', 'done', 'ex', c.exercise_id, 'answer', c.answer,
      'at', (extract(epoch from c.finished_at) * 1000)::bigint, 'result', pilot_private.ai_view(c.result, c.step));
  elsif c.state = 'failed' then return jsonb_build_object('id', c.id, 'state', 'failed', 'error', c.error);
  elsif c.state = 'work' then return jsonb_build_object('id', c.id, 'state', case when c.sent > 1 then 'again' else 'work' end);
  end if;
  if c.sent > 0 then
    return jsonb_build_object('id', c.id, 'state', 'again', 'queued', true,
      'wait', greatest(2, ceil(extract(epoch from c.not_before - clock_timestamp()))));
  end if;
  select * into s from pilot_private.ai_settings;
  select count(*) into place from pilot_private.ai_checks q
    where q.state = 'queue' and q.seen_at > now() - interval '30 seconds' and (q.created_at, q.id) <= (c.created_at, c.id);
  select count(*) into used from pilot_private.ai_sends where at > clock_timestamp() - interval '60 seconds';
  -- The place-th student goes when enough of this minute's requests are a minute old.
  select x.at + interval '60 seconds' into free_at from (
    select at, row_number() over (order by at) as n from pilot_private.ai_sends
    where at > clock_timestamp() - interval '60 seconds') x
    where x.n = place - greatest(0, s.per_minute - used);
  return jsonb_build_object('id', c.id, 'state', 'queue', 'queued', true, 'place', greatest(1, place),
    'wait', case when place <= s.per_minute - used then 1
      else greatest(1, ceil(extract(epoch from coalesce(free_at, clock_timestamp() + interval '60 seconds') - clock_timestamp()))) end);
end;
$$;

-- 1. The student asks for a check. The same p_id again only tells how it goes, so a repeated request is safe.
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
begin
  if actor is null then raise exception 'Assignment access denied' using errcode = '42501'; end if;
  update pilot_private.ai_checks set seen_at = now() where id = p_id and student_id = actor returning * into c;
  if found then return pilot_private.ai_state(c); end if;

  select * into assignment from pilot_private.prototype_assignment(p_class, p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode = '42501'; end if;
  select x->'settings'->'ai' into ai from jsonb_array_elements(assignment.content->'classes') x where x->>'id' = p_class;
  if ai->'on' is distinct from 'true'::jsonb
    or not exists (select 1 from pilot_private.ai_teachers t where t.teacher_id = assignment.teacher_id)
    or not exists (select 1 from pilot_private.ai_settings where enabled) then
    raise exception 'AI check is off' using errcode = '23514';
  end if;
  select e into ex from pilot_private.workspace_lessons l
    cross join lateral jsonb_array_elements(l.public->'sections') s
    cross join lateral jsonb_array_elements(s->'ex') e
    where l.teacher_id = assignment.teacher_id and l.lesson_id = p_lesson and e->>'id' = p_exercise;
  if ex is null or ex->>'type' is distinct from 'essay' or ex->'data'->'noAi' = 'true'::jsonb then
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
  if coalesce(array_length(regexp_split_to_array(clean, '\s+'), 1), 0) < 3 then
    raise exception 'AI: text too short' using errcode = '23514';
  end if;
  if exists (select 1 from pilot_private.ai_checks k where k.student_id = actor
      and (k.state = 'queue' and k.seen_at > now() - interval '30 seconds' or k.state = 'work' and k.started_at > now() - interval '90 seconds')) then
    raise exception 'AI: one check at a time' using errcode = '23514';
  end if;
  select count(*), count(*) filter (where k.exercise_id = p_exercise) into in_lesson, in_exercise
    from pilot_private.ai_checks k where k.student_id = actor and k.teacher_id = assignment.teacher_id
      and k.class_id = p_class and k.lesson_id = p_lesson and k.state = 'done';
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

  insert into pilot_private.ai_checks (id, teacher_id, student_id, class_id, lesson_id, exercise_id, step, answer, job)
    values (p_id, assignment.teacher_id, actor, p_class, p_lesson, p_exercise,
      -- The last check of the lesson always opens everything.
      case when in_lesson = 2 then 3 else least(3, in_exercise + 1) end, clean,
      jsonb_build_object('lang', case when p_lang in ('kk', 'ru', 'en') then p_lang else 'kk' end,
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

-- 2. The server takes a place in this minute. Returns {go: true, ...the work} or how long to wait.
create or replace function public.prototype_ai_take(p_id uuid) returns jsonb
 language plpgsql security definer set search_path to '' as $$
declare
  c pilot_private.ai_checks;
  s record;
  used integer;
  place integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai-queue', 0));
  select * into c from pilot_private.ai_checks where id = p_id for update;
  if not found then raise exception 'AI: no such check' using errcode = 'P0002'; end if;
  if c.state <> 'queue' then return pilot_private.ai_state(c); end if;
  select * into s from pilot_private.ai_settings;
  -- Google counts the day by Pacific time.
  if not s.enabled or (select count(*) from pilot_private.ai_sends
      where at >= date_trunc('day', now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles') >= s.per_day then
    update pilot_private.ai_checks set state = 'failed', error = 'day', finished_at = now() where id = p_id returning * into c;
    return pilot_private.ai_state(c);
  end if;
  if c.not_before > clock_timestamp() then return pilot_private.ai_state(c); end if;
  select count(*) into used from pilot_private.ai_sends where at > clock_timestamp() - interval '60 seconds';
  select count(*) into place from pilot_private.ai_checks q
    where q.state = 'queue' and q.seen_at > now() - interval '30 seconds' and (q.created_at, q.id) <= (c.created_at, c.id);
  if place > s.per_minute - used then return pilot_private.ai_state(c); end if;
  insert into pilot_private.ai_sends default values;
  delete from pilot_private.ai_sends where at < now() - interval '3 days';
  update pilot_private.ai_checks set state = 'work', sent = sent + 1, started_at = clock_timestamp() where id = p_id returning * into c;
  return c.job || jsonb_build_object('go', true, 'id', c.id, 'text', c.answer, 'sent', c.sent);
end;
$$;

-- 3. The server gives the result back.
create or replace function public.prototype_ai_finish(p_id uuid, p_result jsonb, p_error text, p_usage jsonb) returns void
 language sql security definer set search_path to '' as $$
  update pilot_private.ai_checks set state = case when p_result is null then 'failed' else 'done' end,
    result = p_result, error = case when p_result is null then left(coalesce(p_error, 'error'), 40) end,
    usage = p_usage, finished_at = clock_timestamp()
  where id = p_id and state = 'work';
$$;
-- Gemini was overloaded: back to the queue once. False when it was already the second try.
create or replace function public.prototype_ai_again(p_id uuid) returns boolean
 language plpgsql security definer set search_path to '' as $$
begin
  update pilot_private.ai_checks set state = 'queue', not_before = clock_timestamp() + interval '4 seconds', seen_at = now()
    where id = p_id and state = 'work' and sent < 2;
  return found;
end;
$$;

-- How does the check go? A check that got no answer for 90 seconds is given up, and the attempt is not spent.
create or replace function public.prototype_ai_look(p_id uuid) returns jsonb
 language plpgsql security definer set search_path to '' as $$
declare c pilot_private.ai_checks;
begin
  update pilot_private.ai_checks set state = 'failed', error = 'timeout', finished_at = now()
    where id = p_id and student_id = auth.uid() and state = 'work' and started_at < clock_timestamp() - interval '90 seconds';
  select * into c from pilot_private.ai_checks where id = p_id and student_id = auth.uid();
  if not found then raise exception 'Assignment access denied' using errcode = '42501'; end if;
  return pilot_private.ai_state(c);
end;
$$;

-- All finished checks of a lesson. The student gets their own; the teacher gets one student's, with nothing hidden.
create or replace function public.prototype_ai_checks(p_class text, p_lesson text, p_student uuid default null) returns jsonb
 language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'checks', coalesce((select jsonb_agg(case when p_student is null then pilot_private.ai_state(k)
        else jsonb_build_object('id', k.id, 'state', 'done', 'ex', k.exercise_id, 'answer', k.answer,
          'at', (extract(epoch from k.finished_at) * 1000)::bigint, 'result', k.result || jsonb_build_object('step', 4)) end
        order by k.finished_at) from pilot_private.ai_checks k
      where k.class_id = p_class and k.lesson_id = p_lesson and k.state = 'done'
        and case when p_student is null then k.student_id = (select auth.uid())
          else k.student_id = p_student and k.teacher_id = (select auth.uid()) end), '[]'::jsonb),
    'allowed', case when p_student is null then exists (select 1 from pilot_private.prototype_roster r
        join pilot_private.ai_teachers t on t.teacher_id = r.teacher_id
        where r.class_id = p_class and r.student_id = (select auth.uid())) and (select enabled from pilot_private.ai_settings) end,
    -- A check that was going when the page was reloaded.
    'going', (select jsonb_build_object('id', k.id, 'ex', k.exercise_id) from pilot_private.ai_checks k
      where p_student is null and k.student_id = (select auth.uid()) and k.class_id = p_class and k.lesson_id = p_lesson
        and (k.state = 'queue' and k.seen_at > now() - interval '30 seconds' or k.state = 'work' and k.started_at > now() - interval '90 seconds')
      order by k.created_at desc limit 1));
$$;

-- The teacher takes back a mistake the AI was wrong about (or returns it): the student no longer sees it.
create or replace function public.prototype_ai_mark(p_id uuid, p_index integer, p_off boolean) returns void
 language plpgsql security definer set search_path to '' as $$
begin
  update pilot_private.ai_checks set result = jsonb_set(result, array['mistakes', p_index::text, 'off'], to_jsonb(p_off), true)
    where id = p_id and teacher_id = auth.uid() and state = 'done' and p_index >= 0 and jsonb_typeof(result->'mistakes'->p_index) = 'object';
  if not found then raise exception 'Assignment access denied' using errcode = '42501'; end if;
end;
$$;

-- May this teacher turn the check on for a class?
create or replace function public.prototype_ai_allowed() returns boolean
 language sql stable security definer set search_path to '' as $$
  select exists (select 1 from pilot_private.ai_teachers where teacher_id = (select auth.uid()))
    and (select enabled from pilot_private.ai_settings);
$$;

-- A deleted class takes its essays along, as its other answers do.
create or replace function pilot_private.ai_forget() returns trigger
 language plpgsql security definer set search_path to '' as $$
begin
  if jsonb_typeof(new.content->'classes') is distinct from 'array' then return null; end if;
  delete from pilot_private.ai_checks k where k.teacher_id = new.teacher_id
    and not exists (select 1 from jsonb_array_elements(new.content->'classes') x where x->>'id' = k.class_id);
  return null;
end;
$$;
drop trigger if exists ai_forget on pilot_private.workspace_core;
create trigger ai_forget after update of content on pilot_private.workspace_core
  for each row execute function pilot_private.ai_forget();

revoke all on function pilot_private.ai_view(jsonb, integer), pilot_private.ai_state(pilot_private.ai_checks), pilot_private.ai_forget()
  from public, anon, authenticated;
revoke all on function public.prototype_ai_begin(uuid, text, text, text, text, text), public.prototype_ai_look(uuid),
  public.prototype_ai_checks(text, text, uuid), public.prototype_ai_mark(uuid, integer, boolean), public.prototype_ai_allowed() from public, anon;
grant execute on function public.prototype_ai_begin(uuid, text, text, text, text, text), public.prototype_ai_look(uuid),
  public.prototype_ai_checks(text, text, uuid), public.prototype_ai_mark(uuid, integer, boolean), public.prototype_ai_allowed() to authenticated;
-- Only the Edge Function, with the server's key.
revoke all on function public.prototype_ai_take(uuid), public.prototype_ai_finish(uuid, jsonb, text, jsonb), public.prototype_ai_again(uuid)
  from public, anon, authenticated;
grant execute on function public.prototype_ai_take(uuid), public.prototype_ai_finish(uuid, jsonb, text, jsonb), public.prototype_ai_again(uuid)
  to service_role;

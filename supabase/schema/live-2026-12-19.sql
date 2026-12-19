-- Structure of the live database level-line-pilot (tables, functions, rules; no data), read on 2026-12-19, site version r74.
-- For an EMPTY database only: the local test copy (tools/test-db) and a new server. Never run it on the live project.
-- Needs what Supabase itself provides: roles anon, authenticated, service_role, schemas auth and storage.
-- Later files of supabase/migrations/ go on top; everything up to 20261218000100_save_part.sql is already inside.
set check_function_bodies = off;

create schema if not exists pilot_policy;
create schema if not exists pilot_private;
create sequence pilot_private.sync_mark_seq;

create table pilot_private.ai_checks (
  id uuid not null,
  teacher_id uuid not null,
  student_id uuid not null,
  class_id text not null,
  lesson_id text not null,
  exercise_id text not null,
  step integer not null,
  state text default 'queue'::text not null,
  job jsonb not null,
  answer text not null,
  result jsonb,
  error text,
  sent integer default 0 not null,
  usage jsonb,
  created_at timestamp with time zone default now() not null,
  seen_at timestamp with time zone default now() not null,
  not_before timestamp with time zone default now() not null,
  started_at timestamp with time zone,
  finished_at timestamp with time zone,
  speaking boolean default false not null
);

create table pilot_private.ai_sends (
  at timestamp with time zone default clock_timestamp() not null
);

create table pilot_private.ai_settings (
  id boolean default true not null,
  enabled boolean default true not null,
  per_minute integer default 14 not null,
  per_day integer default 480 not null
);

create table pilot_private.ai_teachers (
  teacher_id uuid not null,
  added_at timestamp with time zone default now() not null
);

create table pilot_private.answer_keys (
  exercise_id uuid not null,
  expected jsonb not null
);

create table pilot_private.class_marks (
  teacher_id uuid not null,
  student_id uuid not null,
  mark bigint not null
) with (fillfactor=70);

create table pilot_private.prototype_completions (
  teacher_id uuid not null,
  class_id text not null,
  lesson_id text not null,
  student_id uuid not null,
  finished_at timestamp with time zone default now() not null
);

create table pilot_private.prototype_preferences (
  user_id uuid not null,
  content jsonb not null
);

create table pilot_private.prototype_responses (
  teacher_id uuid not null,
  class_id text not null,
  exercise_id text not null,
  student_id uuid not null,
  answer jsonb not null,
  comment jsonb
);

create table pilot_private.prototype_roster (
  teacher_id uuid not null,
  class_id text not null,
  student_id uuid not null
);

create table pilot_private.prototype_templates (
  template_id text not null,
  content jsonb not null
);

create table pilot_private.prototype_workspaces (
  teacher_id uuid not null,
  revision integer default 0 not null,
  content jsonb default '{"keys": {}, "events": [], "classes": [], "lessons": {}, "materials": [], "publicLessons": {}}'::jsonb not null
);

create table pilot_private.sync_marks (
  user_id uuid not null,
  mark bigint not null,
  own_session uuid,
  prev_mark bigint
);

create table pilot_private.teachers (
  user_id uuid not null
);

create table pilot_private.workspace_core (
  teacher_id uuid not null,
  content jsonb not null
);

create table pilot_private.workspace_lessons (
  teacher_id uuid not null,
  lesson_id text not null,
  keys jsonb,
  public jsonb
);

create table public.pilot_assignments (
  id uuid default gen_random_uuid() not null,
  class_id uuid not null,
  lesson_id uuid not null,
  is_open boolean default false not null
);

create table public.pilot_classes (
  id uuid default gen_random_uuid() not null,
  teacher_id uuid not null,
  title text not null
);

create table public.pilot_completions (
  assignment_id uuid not null,
  student_id uuid not null,
  finished_at timestamp with time zone default now() not null,
  answered_count integer not null,
  skipped_count integer not null
);

create table public.pilot_exercises (
  id uuid default gen_random_uuid() not null,
  lesson_id uuid not null,
  position integer not null,
  section text not null,
  title text not null,
  kind text not null,
  content jsonb not null
);

create table public.pilot_feedback (
  submission_id uuid not null,
  body text not null,
  updated_at timestamp with time zone default now() not null
);

create table public.pilot_lessons (
  id uuid default gen_random_uuid() not null,
  title text not null,
  description text default ''::text not null,
  author_id uuid
);

create table public.pilot_memberships (
  class_id uuid not null,
  student_id uuid not null
);

create table public.pilot_profiles (
  user_id uuid not null,
  display_name text not null
);

create table public.pilot_submissions (
  id uuid default gen_random_uuid() not null,
  assignment_id uuid not null,
  exercise_id uuid not null,
  student_id uuid not null,
  answer jsonb not null,
  correct boolean,
  submitted_at timestamp with time zone default now() not null
);

CREATE OR REPLACE FUNCTION pilot_policy.is_teacher()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from pilot_private.teachers t where t.user_id = (select auth.uid()));
$function$;

CREATE OR REPLACE FUNCTION pilot_policy.teaches_student(student text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from pilot_private.prototype_roster r
    where r.teacher_id = (select auth.uid()) and r.student_id::text = student);
$function$;

CREATE OR REPLACE FUNCTION pilot_private.ai_forget()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if jsonb_typeof(new.content->'classes') is distinct from 'array' then return null; end if;
  delete from pilot_private.ai_checks k where k.teacher_id = new.teacher_id
    and not exists (select 1 from jsonb_array_elements(new.content->'classes') x where x->>'id' = k.class_id);
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION pilot_private.ai_state(c pilot_private.ai_checks)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION pilot_private.ai_view(p_result jsonb, p_step integer)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when p_result is null then null else
    p_result || jsonb_build_object('step', p_step, 'mistakes', coalesce((
      select jsonb_agg(case when p_step = 1 then m - 'right' - 'why' else m - 'hint' end order by n)
      from jsonb_array_elements(p_result->'mistakes') with ordinality t(m, n)
      where m->'off' is distinct from 'true'::jsonb), '[]'::jsonb)) end;
$function$;

CREATE OR REPLACE FUNCTION pilot_private.answer_text(answer jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select lower(btrim(regexp_replace(translate($1 #>> '{}', '’‘', ''''''), '[[:space:]]+', ' ', 'g')));
$function$;

CREATE OR REPLACE FUNCTION pilot_private.bump_sync(ids uuid[])
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with me as (
    select (select auth.uid()) as uid,
           nullif((select auth.jwt()) ->> 'session_id', '')::uuid as sess
  )
  insert into pilot_private.sync_marks as s (user_id, mark, own_session, prev_mark)
    select x.id, nextval('pilot_private.sync_mark_seq'),
           case when x.id = me.uid then me.sess end,
           case when x.id = me.uid and me.sess is not null then 0 end
    from (select distinct id from unnest(ids) id where id is not null order by id) x, me
  on conflict (user_id) do update set
    prev_mark = case
      when excluded.own_session is null then null
      when s.own_session = excluded.own_session then s.prev_mark
      else s.mark end,
    own_session = excluded.own_session,
    mark = excluded.mark;
$function$;

CREATE OR REPLACE FUNCTION pilot_private.enrolled(class_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.pilot_memberships m where m.class_id = $1 and m.student_id = (select auth.uid()));
$function$;

CREATE OR REPLACE FUNCTION pilot_private.prototype_answer_shape_ok(marking jsonb, p_value jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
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

CREATE OR REPLACE FUNCTION pilot_private.prototype_assignment(p_class text, p_lesson text)
 RETURNS TABLE(teacher_id uuid, content jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.teacher_id,
    case when l.keys is null then c.content else jsonb_set(c.content, array['keys', p_lesson], l.keys, true) end
  from pilot_private.prototype_roster r
  join pilot_private.workspace_core c on c.teacher_id = r.teacher_id
  left join pilot_private.workspace_lessons l on l.teacher_id = c.teacher_id and l.lesson_id = p_lesson
  where r.class_id = p_class and r.student_id = (select auth.uid())
    and pilot_private.prototype_lesson_state(c.teacher_id, c.content, p_class, p_lesson, r.student_id) = 'open';
$function$;

CREATE OR REPLACE FUNCTION pilot_private.prototype_final(p_teacher uuid, p_content jsonb, p_class text, p_lesson text, p_student uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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

CREATE OR REPLACE FUNCTION pilot_private.prototype_int(p jsonb)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when jsonb_typeof(p) = 'number' then round((p #>> '{}')::numeric)::integer end;
$function$;

CREATE OR REPLACE FUNCTION pilot_private.prototype_lesson_passed(p_teacher uuid, p_content jsonb, p_class text, p_entry jsonb, p_student uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  final jsonb;
begin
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

CREATE OR REPLACE FUNCTION pilot_private.prototype_lesson_state(p_teacher uuid, p_content jsonb, p_class text, p_lesson text, p_student uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
  if jsonb_typeof(entry->'allow') = 'array' and entry->'allow' ? p_student::text then return 'open'; end if;
  mode := coalesce(entry->>'mode', case when entry->'open' = 'true'::jsonb then 'open' else 'closed' end);
  if mode = 'open' then return 'open'; end if;
  if mode <> 'auto' then return 'closed'; end if;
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
  if previous is null then return 'open'; end if;
  if pilot_private.prototype_lesson_passed(p_teacher, p_content, p_class, previous, p_student) then return 'open'; end if;
  return 'locked';
end;
$function$;

CREATE OR REPLACE FUNCTION pilot_private.prototype_loose(p_text text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select coalesce(nullif(pilot_private.prototype_normalize(regexp_replace(
    replace(n.base, '''', ''), '[,;:"«»“”„]+', ' ', 'g')), ''), n.base)
  from (select pilot_private.prototype_normalize(p_text) as base) n;
$function$;

CREATE OR REPLACE FUNCTION pilot_private.prototype_mark(marking jsonb, p_value jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(coalesce(case rule->>'mode'
    when 'text' then exists(select 1 from jsonb_array_elements_text(rule->'expected') e
      where pilot_private.prototype_loose(p_value #>> array[rule->>'field', (n-1)::text])=pilot_private.prototype_loose(e))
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

CREATE OR REPLACE FUNCTION pilot_private.prototype_normalize(p_text text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select regexp_replace(lower(btrim(regexp_replace(translate(coalesce(p_text,''),'’‘`´',''''''''''), '[[:space:]]+', ' ', 'g'))), '[.!?]+$', '');
$function$;

CREATE OR REPLACE FUNCTION pilot_private.prototype_now()
 RETURNS bigint
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select (extract(epoch from statement_timestamp()) * 1000)::bigint;
$function$;

CREATE OR REPLACE FUNCTION pilot_private.prototype_sequence_fill(rule jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  pool jsonb := rule->'pool';
  want text[];
  used integer[] := '{}';
  result jsonb := '[]'::jsonb;
  piece text;
  idx integer;
  hit integer;
begin
  if jsonb_typeof(pool) is distinct from 'array' then return '[]'::jsonb; end if;
  want := case when coalesce(rule->>'separator', ' ') = ''
    then regexp_split_to_array(rule->'expected'->>0, '')
    else regexp_split_to_array(rule->'expected'->>0, '\s+') end;
  foreach piece in array want loop
    hit := null;
    for idx in 0 .. jsonb_array_length(pool) - 1 loop
      if not idx = any(used) and pilot_private.prototype_normalize(pool->>idx) = piece then hit := idx; exit; end if;
    end loop;
    if hit is null then return '[]'::jsonb; end if;
    used := used || hit;
    result := result || to_jsonb(hit);
  end loop;
  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION pilot_private.reads_lesson(lesson_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.pilot_assignments a where a.lesson_id = $1
    and (pilot_private.teaches(a.class_id) or (a.is_open and pilot_private.enrolled(a.class_id))));
$function$;

CREATE OR REPLACE FUNCTION pilot_private.reads_profile(profile_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.pilot_memberships m where m.student_id = $1 and pilot_private.teaches(m.class_id));
$function$;

CREATE OR REPLACE FUNCTION pilot_private.require_teacher()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare teacher uuid := auth.uid();
begin
  if not exists (select 1 from pilot_private.teachers t where t.user_id = teacher) then
    raise exception 'Teacher access required' using errcode = '42501';
  end if;
  return teacher;
end;
$function$;

CREATE OR REPLACE FUNCTION pilot_private.sync_peers(person uuid)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select array(
    select person
    union select r.student_id from pilot_private.prototype_roster r where r.teacher_id = person
    union select r.teacher_id from pilot_private.prototype_roster r where r.student_id = person);
$function$;

CREATE OR REPLACE FUNCTION pilot_private.sync_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

CREATE OR REPLACE FUNCTION pilot_private.teaches(class_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.pilot_classes c where c.id = $1 and c.teacher_id = (select auth.uid()));
$function$;

CREATE OR REPLACE FUNCTION pilot_private.teaches_assignment(assignment_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.pilot_assignments a where a.id = $1 and pilot_private.teaches(a.class_id));
$function$;

CREATE OR REPLACE FUNCTION pilot_private.workspace_split()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  all_keys jsonb := case when jsonb_typeof(new.content->'keys') = 'object' then new.content->'keys' else '{}'::jsonb end;
  all_public jsonb := case when jsonb_typeof(new.content->'publicLessons') = 'object' then new.content->'publicLessons' else '{}'::jsonb end;
  finals jsonb;
begin
  select coalesce(jsonb_object_agg(x.lesson, x.marks), '{}'::jsonb) into finals from (
    select l.key as lesson, jsonb_object_agg(e.key, e.value) as marks
    from jsonb_each(all_keys) l
    cross join lateral jsonb_each(case when jsonb_typeof(l.value) = 'object' then l.value else '{}'::jsonb end) e
    where e.value->'final' = 'true'::jsonb
    group by l.key) x;
  insert into pilot_private.workspace_core as c (teacher_id, content)
    values (new.teacher_id, jsonb_build_object('keys', finals,
      'classes', case when jsonb_typeof(new.content->'classes') = 'array' then new.content->'classes' else '[]'::jsonb end))
    on conflict (teacher_id) do update set content = excluded.content where c.content is distinct from excluded.content;
  delete from pilot_private.workspace_lessons w
    where w.teacher_id = new.teacher_id and not (all_keys ? w.lesson_id) and not (all_public ? w.lesson_id);
  insert into pilot_private.workspace_lessons as w (teacher_id, lesson_id, keys, public)
    select new.teacher_id, coalesce(k.key, p.key), k.value, p.value
    from jsonb_each(all_keys) k full join jsonb_each(all_public) p on p.key = k.key
    on conflict (teacher_id, lesson_id) do update set keys = excluded.keys, public = excluded.public
      where w.keys is distinct from excluded.keys or w.public is distinct from excluded.public;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pilot_add_student(p_class uuid, p_email text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare teacher uuid := pilot_private.require_teacher();
student auth.users;
begin
  if not exists (select 1 from public.pilot_classes c where c.id = p_class and c.teacher_id = teacher) then
    raise exception 'Class access denied' using errcode = '42501';
  end if;
  select u.* into student from auth.users u
    where u.email = lower(btrim(p_email)) and u.email_confirmed_at is not null
      and u.is_sso_user is false
      and not exists (select 1 from pilot_private.teachers t where t.user_id = u.id);
  if not found then
    raise exception 'Student must register and confirm their email first' using errcode = 'P0002';
  end if;
  insert into public.pilot_profiles (user_id, display_name)
    values (student.id, left(coalesce(nullif(btrim(student.raw_user_meta_data->>'display_name'), ''),
      nullif(split_part(student.email, '@', 1), ''), 'РЈС‡РµРЅРёРє'), 80))
    on conflict do nothing;
  insert into public.pilot_memberships (class_id, student_id)
    values (p_class, student.id) on conflict do nothing;
  return found;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pilot_comment(p_submission uuid, p_body text)
 RETURNS pilot_feedback
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result public.pilot_feedback;
begin
  if not exists (select 1 from public.pilot_submissions s
      where s.id = p_submission and pilot_private.teaches_assignment(s.assignment_id)) then
    raise exception 'Comment is not allowed' using errcode = '42501';
  end if;
  insert into public.pilot_feedback(submission_id, body) values (p_submission, btrim(p_body))
  on conflict (submission_id) do update set body = excluded.body, updated_at = now()
  returning * into result;
  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pilot_create_class(p_title text)
 RETURNS pilot_classes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare teacher uuid := pilot_private.require_teacher();
new_class public.pilot_classes;
begin
  if coalesce(char_length(btrim(p_title)), 0) not between 1 and 100 then
    raise exception 'Enter a class name' using errcode = '22023';
  end if;
  insert into public.pilot_classes (teacher_id, title) values (teacher, btrim(p_title))
    returning * into new_class;
  return new_class;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pilot_create_lesson(p_title text, p_description text, p_exercises jsonb)
 RETURNS pilot_lessons
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare teacher uuid := pilot_private.require_teacher();
new_lesson public.pilot_lessons;
exercise record;
exercise_id uuid;
kind text;
expected text;
public_content jsonb;
begin
  if coalesce(char_length(btrim(p_title)), 0) not between 1 and 130
      or length(coalesce(p_description, '')) > 4000
      or p_exercises is null or jsonb_typeof(p_exercises) <> 'array'
      or octet_length(p_exercises::text) > 500000 then
    raise exception 'Invalid lesson' using errcode = '22023';
  end if;
  if jsonb_array_length(p_exercises) not between 1 and 60 then
    raise exception 'Add between 1 and 60 exercises' using errcode = '22023';
  end if;
  insert into public.pilot_lessons (author_id, title, description)
    values (teacher, btrim(p_title), btrim(coalesce(p_description, ''))) returning * into new_lesson;
  for exercise in select value as item, ordinality::integer as position
    from jsonb_array_elements(p_exercises) with ordinality loop
    kind := exercise.item->>'kind';
    expected := btrim(exercise.item->>'expected');
    if kind is null or kind not in ('reading', 'choice', 'gap', 'writing')
        or coalesce(length(btrim(exercise.item->>'section')), 0) not between 1 and 80
        or coalesce(length(btrim(exercise.item->>'title')), 0) not between 1 and 160
        or coalesce(length(btrim(exercise.item->>'prompt')), 0) not between 1 and 12000
        or (kind in ('gap', 'choice') and coalesce(length(expected), 0) not between 1 and 500) then
      raise exception 'Invalid task at position %', exercise.position using errcode = '22023';
    end if;
    public_content := jsonb_build_object('prompt', btrim(exercise.item->>'prompt'));
    if kind = 'choice' then
      if coalesce(jsonb_typeof(exercise.item->'options'), '') <> 'array' then
        raise exception 'Enter answer options' using errcode = '22023';
      end if;
      if jsonb_array_length(exercise.item->'options') not between 2 and 10
          or not (exercise.item->'options' @> jsonb_build_array(expected))
          or exists (select 1 from jsonb_array_elements(exercise.item->'options') o(value)
            where jsonb_typeof(o.value) <> 'string' or length(btrim(o.value #>> '{}')) not between 1 and 500)
          or exists (select 1 from jsonb_array_elements(exercise.item->'options') o(value)
            group by o.value having count(*) > 1) then
        raise exception 'Enter unique answer options and a correct option' using errcode = '22023';
      end if;
      public_content := public_content || jsonb_build_object('options', exercise.item->'options');
    end if;
    insert into public.pilot_exercises (lesson_id, position, section, title, kind, content)
      values (new_lesson.id, exercise.position, btrim(exercise.item->>'section'),
        btrim(exercise.item->>'title'), kind, public_content) returning id into exercise_id;
    if kind in ('gap', 'choice') then
      insert into pilot_private.answer_keys values (exercise_id, to_jsonb(expected));
    end if;
  end loop;
  return new_lesson;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pilot_finish(p_assignment uuid, p_allow_incomplete boolean DEFAULT false)
 RETURNS pilot_completions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  learner uuid := auth.uid();
  lesson uuid;
  answered integer;
  skipped integer;
  result public.pilot_completions;
begin
  select a.lesson_id into lesson from public.pilot_assignments a
  where a.id = p_assignment and a.is_open and pilot_private.enrolled(a.class_id);
  if not found then raise exception 'Completion is not allowed' using errcode = '42501'; end if;
  select c.* into result from public.pilot_completions c where c.assignment_id = p_assignment and c.student_id = learner;
  if found then return result; end if;
  select count(s.id), count(*) - count(s.id) into answered, skipped
  from public.pilot_exercises e
  left join public.pilot_submissions s on s.exercise_id = e.id and s.assignment_id = p_assignment and s.student_id = learner
  where e.lesson_id = lesson and e.kind <> 'reading';
  if skipped > 0 and p_allow_incomplete is not true then
    raise exception 'There are unfinished exercises' using errcode = '23514';
  end if;
  insert into public.pilot_completions(assignment_id, student_id, answered_count, skipped_count)
  values (p_assignment, learner, answered, skipped)
  on conflict (assignment_id, student_id) do nothing returning * into result;
  if not found then
    select c.* into strict result from public.pilot_completions c where c.assignment_id = p_assignment and c.student_id = learner;
  end if;
  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pilot_publish_lesson(p_class uuid, p_lesson uuid)
 RETURNS pilot_assignments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare teacher uuid := pilot_private.require_teacher();
assignment public.pilot_assignments;
begin
  if not exists (select 1 from public.pilot_classes c where c.id = p_class and c.teacher_id = teacher)
    or not exists (select 1 from public.pilot_lessons l where l.id = p_lesson and l.author_id = teacher) then
    raise exception 'Class or lesson access denied' using errcode = '42501';
  end if;
  insert into public.pilot_assignments (class_id, lesson_id, is_open) values (p_class, p_lesson, true)
    on conflict (class_id, lesson_id) do update set is_open = true returning * into assignment;
  return assignment;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pilot_setup_profile()
 RETURNS TABLE(user_id uuid, display_name text, is_teacher boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare account auth.users;
begin
  select u.* into account from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null and u.email is not null;
  if not found then
    raise exception 'Confirm your email first' using errcode = '42501';
  end if;
  insert into public.pilot_profiles as p (user_id, display_name)
    values (account.id, left(coalesce(nullif(btrim(account.raw_user_meta_data->>'display_name'), ''),
      nullif(split_part(account.email, '@', 1), ''), 'Ученик'), 80))
    on conflict on constraint pilot_profiles_pkey do nothing;
  if found and account.raw_user_meta_data->>'requested_role' = 'teacher' then
    insert into pilot_private.teachers (user_id) values (account.id) on conflict do nothing;
  end if;
  return query select p.user_id, p.display_name,
    exists(select 1 from pilot_private.teachers t where t.user_id = p.user_id)
    from public.pilot_profiles p where p.user_id = account.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pilot_submit(p_assignment uuid, p_exercise uuid, p_answer jsonb)
 RETURNS pilot_submissions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  learner uuid := auth.uid();
  exercise_kind text;
  expected jsonb;
  verdict boolean;
  submission public.pilot_submissions;
begin
  select e.kind into exercise_kind
  from public.pilot_assignments a
  join public.pilot_exercises e on e.lesson_id = a.lesson_id and e.id = p_exercise
  where a.id = p_assignment and a.is_open and pilot_private.enrolled(a.class_id);
  if not found or exercise_kind = 'reading' then
    raise exception 'Submission is not allowed' using errcode = '42501';
  end if;
  select s.* into submission from public.pilot_submissions s
  where s.assignment_id = p_assignment and s.exercise_id = p_exercise and s.student_id = learner;
  if found then return submission; end if;

  if p_answer is null or octet_length(p_answer::text) > 18000 then
    raise exception 'Invalid answer' using errcode = '22023';
  end if;
  if exercise_kind in ('gap', 'writing') and (jsonb_typeof(p_answer) <> 'string' or btrim(p_answer #>> '{}') = '') then
    raise exception 'A text answer is required' using errcode = '22023';
  end if;
  if exercise_kind = 'choice' and not exists (
    select 1 from public.pilot_exercises e, jsonb_array_elements_text(e.content->'options') as choice(value)
    where e.id = p_exercise and to_jsonb(choice.value) = p_answer
  ) then raise exception 'Select a listed option' using errcode = '22023'; end if;

  if exercise_kind <> 'writing' then
    select k.expected into strict expected from pilot_private.answer_keys k where k.exercise_id = p_exercise;
    verdict := case when exercise_kind = 'gap'
      then pilot_private.answer_text(p_answer) = pilot_private.answer_text(expected)
      else p_answer = expected end;
  end if;
  insert into public.pilot_submissions(assignment_id, exercise_id, student_id, answer, correct)
  values (p_assignment, p_exercise, learner, p_answer, verdict)
  on conflict (assignment_id, exercise_id, student_id) do nothing returning * into submission;
  if not found then
    select s.* into strict submission from public.pilot_submissions s
    where s.assignment_id = p_assignment and s.exercise_id = p_exercise and s.student_id = learner;
  end if;
  return submission;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_ai_again(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update pilot_private.ai_checks set state = 'queue', not_before = clock_timestamp() + interval '4 seconds', seen_at = now()
    where id = p_id and state = 'work' and sent < 2;
  return found;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_ai_allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from pilot_private.ai_teachers where teacher_id = (select auth.uid()))
    and (select enabled from pilot_private.ai_settings);
$function$;

CREATE OR REPLACE FUNCTION public.prototype_ai_begin(p_id uuid, p_class text, p_lesson text, p_exercise text, p_text text, p_lang text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.prototype_ai_checks(p_class text, p_lesson text, p_student uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.prototype_ai_finish(p_id uuid, p_result jsonb, p_error text, p_usage jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update pilot_private.ai_checks set state = case when p_result is null then 'failed' else 'done' end,
    result = p_result, error = case when p_result is null then left(coalesce(p_error, 'error'), 40) end,
    usage = p_usage, finished_at = clock_timestamp()
  where id = p_id and state = 'work';
$function$;

CREATE OR REPLACE FUNCTION public.prototype_ai_look(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c pilot_private.ai_checks;
begin
  update pilot_private.ai_checks set state = 'failed', error = 'timeout', finished_at = now()
    where id = p_id and student_id = auth.uid() and state = 'work' and started_at < clock_timestamp() - interval '90 seconds';
  select * into c from pilot_private.ai_checks where id = p_id and student_id = auth.uid();
  if not found then raise exception 'Assignment access denied' using errcode = '42501'; end if;
  return pilot_private.ai_state(c);
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_ai_mark(p_id uuid, p_index integer, p_off boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update pilot_private.ai_checks set result = jsonb_set(result, array['mistakes', p_index::text, 'off'], to_jsonb(p_off), true)
    where id = p_id and teacher_id = auth.uid() and state = 'done' and p_index >= 0 and jsonb_typeof(result->'mistakes'->p_index) = 'object';
  if not found then raise exception 'Assignment access denied' using errcode = '42501'; end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_ai_take(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.prototype_class_rating(p_class text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  owner uuid;
  content jsonb;
  result jsonb;
begin
  if actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select w.teacher_id, w.content into owner, content
  from pilot_private.workspace_core w
  where exists (select 1 from jsonb_array_elements(w.content->'classes') c where c->>'id' = p_class)
    and (w.teacher_id = actor or exists (select 1 from pilot_private.prototype_roster r
      where r.teacher_id = w.teacher_id and r.class_id = p_class and r.student_id = actor))
  limit 1;
  if owner is null then
    raise exception 'class not found' using errcode = '42501';
  end if;

  with lessons as (
    select x.a as entry
    from jsonb_array_elements(content->'classes') c
    cross join lateral jsonb_array_elements(c->'lessons') x(a)
    where c->>'id' = p_class
  ),
  students as (
    select distinct r.student_id as id from pilot_private.prototype_roster r
    where r.teacher_id = owner and r.class_id = p_class
  ),
  scores as (
    select s.student_id,
      sum(case when a->'final' = 'true'::jsonb then coalesce(pilot_private.prototype_int(a->'best'), 0)
               when jsonb_typeof(a->'items') = 'array' then (select count(*) from jsonb_array_elements(a->'items') i where i = 'true'::jsonb)
               else 0 end) as right_n,
      sum(case when a->'final' = 'true'::jsonb then coalesce(pilot_private.prototype_int(a->'total'), 0)
               when jsonb_typeof(a->'items') = 'array' then jsonb_array_length(a->'items')
               else 0 end) as all_n
    from pilot_private.prototype_responses s
    cross join lateral (select s.answer as a) v
    where s.teacher_id = owner and s.class_id = p_class
      and s.answer is not null and coalesce(s.answer->'partial', 'false'::jsonb) <> 'true'::jsonb
    group by s.student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', st.id,
      'name', coalesce(p.display_name, left(nullif(btrim(u.raw_user_meta_data->>'display_name'), ''), 80), 'Ученик'),
      'done', (select count(*) from lessons l
        where pilot_private.prototype_lesson_passed(owner, content, p_class, l.entry, st.id)),
      'accuracy', case when coalesce(sc.all_n, 0) > 0 then round(sc.right_n * 100.0 / sc.all_n)::int end
    )), '[]'::jsonb)
  into result
  from students st
  join auth.users u on u.id = st.id
  left join public.pilot_profiles p on p.user_id = st.id
  left join scores sc on sc.student_id = st.id;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_comment(p_class text, p_exercise text, p_student uuid, p_text text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  teacher uuid := pilot_private.require_teacher();
  entry jsonb;
begin
  if p_text is not null and length(btrim(p_text)) not between 1 and 4000 then
    raise exception 'Invalid comment' using errcode='22023';
  end if;
  update pilot_private.prototype_responses
    set comment = case when p_text is null then null
      else jsonb_build_object('text',btrim(p_text),'at',pilot_private.prototype_now(),'by',teacher) end
    where teacher_id=teacher and class_id=p_class and exercise_id=p_exercise and student_id=p_student
    returning comment into entry;
  if not found then raise exception 'Response not found' using errcode='42501'; end if;
  return entry;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_enroll(p_class text, p_email text, p_student uuid, p_remove boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  teacher uuid := pilot_private.require_teacher();
  student uuid;
begin
  perform 1 from pilot_private.prototype_workspaces w
    where w.teacher_id = teacher and exists (
      select 1 from jsonb_array_elements(w.content->'classes') c where c->>'id' = p_class
    ) for update;
  if not found then raise exception 'Class access denied' using errcode = '42501'; end if;
  if p_remove then
    delete from pilot_private.prototype_roster r where r.teacher_id = teacher
      and r.class_id = p_class and r.student_id = p_student;
  else
    select u.id into student from auth.users u
      where u.email_confirmed_at is not null and u.is_sso_user is false
        and ((p_email is not null and u.email = lower(btrim(p_email))) or
          (p_student = u.id and exists (select 1 from pilot_private.prototype_roster r
            where r.teacher_id = teacher and r.student_id = u.id)))
        and not exists (select 1 from pilot_private.teachers t where t.user_id = u.id);
    if not found then raise exception 'Student must register first' using errcode = 'P0002'; end if;
    insert into pilot_private.prototype_roster values (teacher, p_class, student) on conflict do nothing;
  end if;
  return found;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_final_submit(p_class text, p_lesson text, p_exercise text, p_value jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if finished then stored := stored || jsonb_build_object('items', results); end if;
  insert into pilot_private.prototype_responses (teacher_id,class_id,exercise_id,student_id,answer)
    values (assignment.teacher_id,p_class,p_exercise,actor,stored)
    on conflict (teacher_id,class_id,exercise_id,student_id) do update set answer = excluded.answer;
  return stored || jsonb_build_object('pass', pass, 'allowed', allowed);
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_finish(p_class text, p_lesson text, p_allow_incomplete boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  assignment record;
  stamp timestamptz;
begin
  select * into assignment from pilot_private.prototype_assignment(p_class,p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|',actor,assignment.teacher_id,p_class,p_lesson),0));
  select finished_at into stamp from pilot_private.prototype_completions c
    where c.teacher_id=assignment.teacher_id and c.class_id=p_class and c.lesson_id=p_lesson and c.student_id=actor;
  if not found then
    if p_allow_incomplete is not true and exists(
      select 1 from jsonb_object_keys(coalesce(assignment.content->'keys'->p_lesson,'{}'::jsonb)) exercise(id)
      where not exists(select 1 from pilot_private.prototype_responses r where r.teacher_id=assignment.teacher_id
        and r.class_id=p_class and r.exercise_id=exercise.id and r.student_id=actor)
    ) then raise exception 'Exercises remain' using errcode='23514'; end if;
    insert into pilot_private.prototype_completions (teacher_id,class_id,lesson_id,student_id)
      values (assignment.teacher_id,p_class,p_lesson,actor) returning finished_at into stamp;
  end if;
  return (extract(epoch from stamp)*1000)::bigint;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_gap_text_try(p_class text, p_lesson text, p_exercise text, p_gap integer, p_text text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  assignment record;
  marking jsonb;
  rule jsonb;
  total integer;
  previous jsonb;
  vals jsonb;
  gaps jsonb;
  gap jsonb;
  right_word boolean;
  max_errors integer := 3;
  stored jsonb;
  items jsonb;
begin
  select * into assignment from pilot_private.prototype_assignment(p_class,p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|',actor,assignment.teacher_id,p_class,p_lesson),0));
  if exists(select 1 from pilot_private.prototype_completions c where c.teacher_id=assignment.teacher_id
      and c.class_id=p_class and c.lesson_id=p_lesson and c.student_id=actor) then
    raise exception 'Lesson already completed' using errcode='23514';
  end if;
  marking := assignment.content->'keys'->p_lesson->p_exercise;
  -- Only gap exercises with text answers: every rule is a 'text' or 'any' rule on field 'g'.
  if marking is null or marking->>'kind' is distinct from 'auto' or marking->'final' = 'true'::jsonb
    or jsonb_typeof(marking->'rules') is distinct from 'array' or jsonb_array_length(marking->'rules') = 0
    or exists (select 1 from jsonb_array_elements(marking->'rules') r
      where r->>'mode' not in ('text','any') or r->>'field' is distinct from 'g') then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  total := jsonb_array_length(marking->'rules');
  if p_gap is null or p_gap < 0 or p_gap >= total or p_text is null or length(p_text) > 300
    or length(pilot_private.prototype_normalize(p_text)) = 0 then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  rule := marking->'rules'->p_gap;
  -- Two options in the gap: two tries.
  if rule->'tries' = '2'::jsonb then max_errors := 2; end if;

  select r.answer into previous from pilot_private.prototype_responses r
    where r.teacher_id=assignment.teacher_id and r.class_id=p_class and r.exercise_id=p_exercise and r.student_id=actor;
  if previous is not null and previous->'partial' is distinct from 'true'::jsonb then return previous; end if;

  vals := case when jsonb_typeof(previous->'v'->'g') = 'object' then previous->'v'->'g' else '{}'::jsonb end;
  gaps := case when jsonb_typeof(previous->'gaps') = 'array' and jsonb_array_length(previous->'gaps') = total
    then previous->'gaps'
    else (select jsonb_agg(jsonb_build_object('err', 0, 'ok', false, 'shown', false)) from generate_series(1, total)) end;
  gap := gaps->p_gap;
  if gap->'ok' = 'true'::jsonb or gap->'shown' = 'true'::jsonb then return previous; end if;

  right_word := case when rule->>'mode' = 'any' then true
    else exists(select 1 from jsonb_array_elements_text(rule->'expected') e
      where pilot_private.prototype_loose(p_text) = pilot_private.prototype_loose(e)) end;
  if right_word then
    -- Shown as the teacher wrote it when it is the main answer ("doesnt like" becomes "doesn't like").
    vals := vals || jsonb_build_object(p_gap::text, case when rule->>'mode' = 'text' and rule ? 'show'
      and pilot_private.prototype_loose(rule->>'show') = pilot_private.prototype_loose(p_text) then rule->>'show' else btrim(p_text) end);
    gap := gap || '{"ok": true}'::jsonb;
  else
    gap := jsonb_set(gap, '{err}', to_jsonb(coalesce((gap->>'err')::integer, 0) + 1));
    if (gap->>'err')::integer >= max_errors then
      gap := gap || '{"shown": true}'::jsonb;
      vals := vals || jsonb_build_object(p_gap::text, coalesce(rule->>'show', rule->'expected'->>0, ''));
    end if;
  end if;
  gaps := jsonb_set(gaps, array[p_gap::text], gap);

  stored := jsonb_build_object('v', jsonb_build_object('g', vals), 'gaps', gaps, 'at', pilot_private.prototype_now());
  if not exists (select 1 from jsonb_array_elements(gaps) g where g->'ok' <> 'true'::jsonb and g->'shown' <> 'true'::jsonb) then
    select jsonb_agg(g->'ok' order by n) into items from jsonb_array_elements(gaps) with ordinality as x(g, n);
    stored := stored || jsonb_build_object('items', items, 'tries', 1, 'ok', not items @> '[false]'::jsonb);
  else
    stored := stored || '{"partial": true}'::jsonb;
  end if;

  insert into pilot_private.prototype_responses (teacher_id,class_id,exercise_id,student_id,answer)
    values (assignment.teacher_id,p_class,p_exercise,actor,stored)
    on conflict (teacher_id,class_id,exercise_id,student_id) do update set answer = excluded.answer;
  return stored || jsonb_build_object('right', right_word, 'gap', p_gap);
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_gap_try(p_class text, p_lesson text, p_exercise text, p_gap integer, p_word integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  assignment record;
  marking jsonb;
  rule jsonb;
  total integer;
  previous jsonb;
  placed jsonb;
  gaps jsonb;
  gap jsonb;
  right_word boolean;
  shown_word integer;
  max_errors constant integer := 3;
  stored jsonb;
  items jsonb;
begin
  select * into assignment from pilot_private.prototype_assignment(p_class,p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|',actor,assignment.teacher_id,p_class,p_lesson),0));
  if exists(select 1 from pilot_private.prototype_completions c where c.teacher_id=assignment.teacher_id
      and c.class_id=p_class and c.lesson_id=p_lesson and c.student_id=actor) then
    raise exception 'Lesson already completed' using errcode='23514';
  end if;
  marking := assignment.content->'keys'->p_lesson->p_exercise;
  if marking is null or marking->>'kind' is distinct from 'auto' or marking->'final' = 'true'::jsonb
    or jsonb_typeof(marking->'rules') is distinct from 'array'
    or exists (select 1 from jsonb_array_elements(marking->'rules') r where r->>'mode' is distinct from 'member' or r->>'field' is distinct from 'p') then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  total := jsonb_array_length(marking->'rules');
  if p_gap is null or p_gap < 0 or p_gap >= total or p_word is null or p_word < 0 or p_word > 500 then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  rule := marking->'rules'->p_gap;

  select r.answer into previous from pilot_private.prototype_responses r
    where r.teacher_id=assignment.teacher_id and r.class_id=p_class and r.exercise_id=p_exercise and r.student_id=actor;
  if previous is not null and previous->'partial' is distinct from 'true'::jsonb then return previous; end if;

  placed := case when jsonb_typeof(previous->'v'->'p') = 'object' then previous->'v'->'p' else '{}'::jsonb end;
  gaps := case when jsonb_typeof(previous->'gaps') = 'array' and jsonb_array_length(previous->'gaps') = total
    then previous->'gaps'
    else (select jsonb_agg(jsonb_build_object('err', 0, 'ok', false, 'shown', false)) from generate_series(1, total)) end;
  gap := gaps->p_gap;

  if gap->'ok' = 'true'::jsonb or gap->'shown' = 'true'::jsonb then
    return previous;
  end if;
  if exists (select 1 from jsonb_each(placed) e where e.value = to_jsonb(p_word)) then
    raise exception 'Invalid response' using errcode='22023';
  end if;

  right_word := (rule->'expected') @> jsonb_build_array(p_word);
  if right_word then
    placed := placed || jsonb_build_object(p_gap::text, p_word);
    gap := gap || '{"ok": true}'::jsonb;
  else
    gap := jsonb_set(gap, '{err}', to_jsonb(coalesce((gap->>'err')::integer, 0) + 1));
    if (gap->>'err')::integer >= max_errors then
      select e.value::integer into shown_word
      from jsonb_array_elements_text(rule->'expected') with ordinality as e(value, n)
      where not exists (select 1 from jsonb_each(placed) x where x.value = to_jsonb(e.value::integer))
      order by e.n limit 1;
      gap := gap || '{"shown": true}'::jsonb;
      if shown_word is not null then placed := placed || jsonb_build_object(p_gap::text, shown_word); end if;
    end if;
  end if;
  gaps := jsonb_set(gaps, array[p_gap::text], gap);

  stored := jsonb_build_object('v', jsonb_build_object('p', placed), 'gaps', gaps, 'at', pilot_private.prototype_now());
  if not exists (select 1 from jsonb_array_elements(gaps) g where g->'ok' <> 'true'::jsonb and g->'shown' <> 'true'::jsonb) then
    select jsonb_agg(g->'ok' order by n) into items from jsonb_array_elements(gaps) with ordinality as x(g, n);
    stored := stored || jsonb_build_object('items', items, 'tries', 1,
      'ok', not items @> '[false]'::jsonb);
  else
    stored := stored || '{"partial": true}'::jsonb;
  end if;

  insert into pilot_private.prototype_responses (teacher_id,class_id,exercise_id,student_id,answer)
    values (assignment.teacher_id,p_class,p_exercise,actor,stored)
    on conflict (teacher_id,class_id,exercise_id,student_id) do update set answer = excluded.answer;
  return stored || jsonb_build_object('right', right_word, 'gap', p_gap);
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_item_try(p_class text, p_lesson text, p_exercise text, p_item integer, p_value integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  assignment record;
  marking jsonb;
  rule jsonb;
  field text;
  total integer;
  previous jsonb;
  vals jsonb;
  gaps jsonb;
  gap jsonb;
  fits jsonb;
  right_item boolean;
  shown_value integer;
  chosen jsonb;
  stored jsonb;
  items jsonb;
begin
  select * into assignment from pilot_private.prototype_assignment(p_class,p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|',actor,assignment.teacher_id,p_class,p_lesson),0));
  if exists(select 1 from pilot_private.prototype_completions c where c.teacher_id=assignment.teacher_id
      and c.class_id=p_class and c.lesson_id=p_lesson and c.student_id=actor) then
    raise exception 'Lesson already completed' using errcode='23514';
  end if;
  marking := assignment.content->'keys'->p_lesson->p_exercise;
  if marking is null or marking->>'kind' is distinct from 'auto' or marking->'final' = 'true'::jsonb
    or jsonb_typeof(marking->'rules') is distinct from 'array' or jsonb_array_length(marking->'rules') = 0 then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  field := marking->'rules'->0->>'field';
  -- Only matching (field 'm') and true / false (field 's' with a yes / no / 'ns' answer; tests use 's' with sets).
  if field is null or field not in ('m','s')
    or exists (select 1 from jsonb_array_elements(marking->'rules') r where r->>'field' is distinct from field
      or (field = 'm' and r->>'mode' not in ('equal','member'))
      or (field = 's' and (r->>'mode' is distinct from 'equal' or (jsonb_typeof(r->'expected') is distinct from 'boolean' and r->'expected' is distinct from '"ns"'::jsonb)))) then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  total := jsonb_array_length(marking->'rules');
  if p_item is null or p_item < 0 or p_item >= total or p_value is null or p_value < 0
    or p_value >= (case when field = 's' then 3 else total end) then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  rule := marking->'rules'->p_item;

  select r.answer into previous from pilot_private.prototype_responses r
    where r.teacher_id=assignment.teacher_id and r.class_id=p_class and r.exercise_id=p_exercise and r.student_id=actor;
  if previous is not null and previous->'partial' is distinct from 'true'::jsonb then return previous; end if;

  -- An unfinished answer of the old kind (a common check button) starts again.
  vals := case when previous ? 'gaps' and jsonb_typeof(previous->'v'->field) = 'object' then previous->'v'->field else '{}'::jsonb end;
  gaps := case when jsonb_typeof(previous->'gaps') = 'array' and jsonb_array_length(previous->'gaps') = total
    then previous->'gaps'
    else (select jsonb_agg(jsonb_build_object('err', 0, 'ok', false, 'shown', false)) from generate_series(1, total)) end;
  gap := gaps->p_item;
  if gap->'ok' = 'true'::jsonb or gap->'shown' = 'true'::jsonb then return previous; end if;

  if field = 's' then
    chosen := case when p_value = 2 then '"ns"'::jsonb else to_jsonb(p_value = 1) end;
    right_item := (rule->'expected') = chosen;
    vals := vals || jsonb_build_object(p_item::text, chosen);
    gap := gap || case when right_item then '{"ok": true}'::jsonb else jsonb_build_object('err', 1, 'shown', true, 'right', rule->'expected') end;
  else
    if exists (select 1 from jsonb_each(vals) e where e.value = to_jsonb(p_value)) then
      raise exception 'Invalid response' using errcode='22023';
    end if;
    fits := case when jsonb_typeof(rule->'expected') = 'array' then rule->'expected' else jsonb_build_array(rule->'expected') end;
    right_item := fits @> jsonb_build_array(p_value);
    if right_item then
      vals := vals || jsonb_build_object(p_item::text, p_value);
      gap := gap || '{"ok": true}'::jsonb;
    else
      gap := jsonb_set(gap, '{err}', to_jsonb(coalesce((gap->>'err')::integer, 0) + 1));
      if (gap->>'err')::integer >= 3 then
        select e.value::integer into shown_value
        from jsonb_array_elements_text(fits) with ordinality as e(value, n)
        where not exists (select 1 from jsonb_each(vals) x where x.value = to_jsonb(e.value::integer))
        order by e.n limit 1;
        gap := gap || '{"shown": true}'::jsonb;
        if shown_value is not null then vals := vals || jsonb_build_object(p_item::text, shown_value); end if;
      end if;
    end if;
  end if;
  gaps := jsonb_set(gaps, array[p_item::text], gap);

  stored := jsonb_build_object('v', jsonb_build_object(field, vals), 'gaps', gaps, 'at', pilot_private.prototype_now());
  if not exists (select 1 from jsonb_array_elements(gaps) g where g->'ok' <> 'true'::jsonb and g->'shown' <> 'true'::jsonb) then
    select jsonb_agg(g->'ok' order by n) into items from jsonb_array_elements(gaps) with ordinality as x(g, n);
    stored := stored || jsonb_build_object('items', items, 'tries', 1, 'ok', not items @> '[false]'::jsonb);
  else
    stored := stored || '{"partial": true}'::jsonb;
  end if;

  insert into pilot_private.prototype_responses (teacher_id,class_id,exercise_id,student_id,answer)
    values (assignment.teacher_id,p_class,p_exercise,actor,stored)
    on conflict (teacher_id,class_id,exercise_id,student_id) do update set answer = excluded.answer;
  return stored || jsonb_build_object('right', right_item, 'gap', p_item);
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_lesson_answers(p_class text, p_lesson text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.prototype_name(p_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.pilot_setup_profile();
  if coalesce(length(btrim(p_name)),0) not between 1 and 80 then
    raise exception 'Invalid profile name' using errcode='22023';
  end if;
  update public.pilot_profiles set display_name=btrim(p_name) where user_id=auth.uid();
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_retry_try(p_class text, p_lesson text, p_exercise text, p_value jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  assignment record;
  marking jsonb;
  previous jsonb;
  results jsonb;
  before jsonb;
  total integer;
  tries integer;
  max_tries constant integer := 3;
  v jsonb := p_value;
  shown jsonb := '[]'::jsonb;
  rule jsonb;
  field text;
  stored jsonb;
  i integer;
begin
  select * into assignment from pilot_private.prototype_assignment(p_class,p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|',actor,assignment.teacher_id,p_class,p_lesson),0));
  if exists(select 1 from pilot_private.prototype_completions c where c.teacher_id=assignment.teacher_id
      and c.class_id=p_class and c.lesson_id=p_lesson and c.student_id=actor) then
    raise exception 'Lesson already completed' using errcode='23514';
  end if;
  marking := assignment.content->'keys'->p_lesson->p_exercise;
  if marking is null or marking->>'kind' is distinct from 'auto' or marking->'final' = 'true'::jsonb
    or jsonb_typeof(marking->'rules') is distinct from 'array' or jsonb_array_length(marking->'rules') = 0
    or exists (select 1 from jsonb_array_elements(marking->'rules') r
      where r->>'field' not in ('m','o','b') or (r->>'field' = 'b' and r->>'mode' is distinct from 'sequence'))
    or jsonb_typeof(p_value) is distinct from 'object' or octet_length(p_value::text) > 200000 then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  if not pilot_private.prototype_answer_shape_ok(marking, p_value) then
    raise exception 'Invalid answer format' using errcode='22023';
  end if;

  select r.answer into previous from pilot_private.prototype_responses r
    where r.teacher_id=assignment.teacher_id and r.class_id=p_class and r.exercise_id=p_exercise and r.student_id=actor;
  if previous is not null and previous->'partial' is distinct from 'true'::jsonb then return previous; end if;

  total := jsonb_array_length(marking->'rules');
  results := pilot_private.prototype_mark(marking, p_value);
  before := case when previous->'retry' = 'true'::jsonb and jsonb_typeof(previous->'items') = 'array'
    and jsonb_array_length(previous->'items') = total then previous->'items' end;
  if before is not null then
    select jsonb_agg(r.value = 'true'::jsonb or before->((r.n - 1)::integer) = 'true'::jsonb order by r.n) into results
      from jsonb_array_elements(results) with ordinality r(value, n);
  end if;
  tries := coalesce(case when before is not null then (previous->>'tries')::integer end, 0) + 1;

  if not results @> '[false]'::jsonb or tries >= max_tries then
    for i in 0 .. total - 1 loop
      continue when results->i = 'true'::jsonb;
      shown := shown || to_jsonb(i);
      rule := marking->'rules'->i;
      field := rule->>'field';
      if field = 'o' then
        if jsonb_typeof(v->'o') = 'array' and jsonb_array_length(v->'o') > i then
          v := jsonb_set(v, array['o', i::text], rule->'expected');
        end if;
      else
        if jsonb_typeof(v->field) is distinct from 'object' then v := v || jsonb_build_object(field, '{}'::jsonb); end if;
        v := jsonb_set(v, array[field, i::text],
          case when field = 'm' then rule->'expected' else pilot_private.prototype_sequence_fill(rule) end, true);
      end if;
    end loop;
    stored := jsonb_build_object('v', v, 'items', results, 'tries', tries, 'shown', shown,
      'ok', not results @> '[false]'::jsonb, 'at', pilot_private.prototype_now());
  else
    stored := jsonb_build_object('v', p_value, 'items', results, 'tries', tries, 'partial', true, 'retry', true,
      'at', pilot_private.prototype_now());
  end if;

  insert into pilot_private.prototype_responses (teacher_id,class_id,exercise_id,student_id,answer)
    values (assignment.teacher_id,p_class,p_exercise,actor,stored)
    on conflict (teacher_id,class_id,exercise_id,student_id) do update set answer = excluded.answer;
  return stored;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_save(p_revision integer, p_content jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  teacher uuid := pilot_private.require_teacher();
  current_revision integer;
begin
  if jsonb_typeof(p_content) is distinct from 'object'
    or jsonb_typeof(p_content->'classes') is distinct from 'array'
    or jsonb_typeof(p_content->'materials') is distinct from 'array'
    or jsonb_typeof(p_content->'lessons') is distinct from 'object'
    or jsonb_typeof(p_content->'publicLessons') is distinct from 'object'
    or jsonb_typeof(p_content->'keys') is distinct from 'object'
    or octet_length(p_content::text) > 12500000 then
    raise exception 'Invalid workspace' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_content->'classes') c
    where (c->>'id') is null or (c->>'id') !~ '^[A-Za-z0-9_-]{1,80}$'
      or c->>'teacherId' is distinct from teacher::text
      or jsonb_typeof(c->'lessons') is distinct from 'array') then
    raise exception 'Invalid classroom' using errcode = '22023';
  end if;
  insert into pilot_private.prototype_workspaces (teacher_id) values (teacher) on conflict do nothing;
  update pilot_private.prototype_workspaces
    set content = p_content, revision = revision + 1
    where teacher_id = teacher and revision = p_revision
    returning revision into current_revision;
  if not found then raise exception 'Workspace changed in another session' using errcode = '40001'; end if;
  return current_revision;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_save_part(p_revision integer, p_patch jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  teacher uuid := pilot_private.require_teacher();
  full_send boolean := coalesce(p_patch->'full' = 'true'::jsonb, false);
  gone text[];
  stored jsonb;
  stored_revision integer;
  part text;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or octet_length(p_patch::text) > 12500000
    or jsonb_typeof(coalesce(p_patch->'removed', '[]'::jsonb)) <> 'array' then
    raise exception 'Invalid workspace' using errcode = '22023';
  end if;
  foreach part in array array['lessons', 'keys', 'publicLessons'] loop
    if p_patch ? part and jsonb_typeof(p_patch->part) <> 'object' then
      raise exception 'Invalid workspace' using errcode = '22023';
    end if;
  end loop;
  foreach part in array array['classes', 'materials', 'events'] loop
    if p_patch ? part and jsonb_typeof(p_patch->part) <> 'array' then
      raise exception 'Invalid workspace' using errcode = '22023';
    end if;
  end loop;
  -- A lesson always comes together with its answer keys and its public version.
  if exists (select 1 from jsonb_object_keys(coalesce(p_patch->'lessons', '{}'::jsonb)) id
      where not coalesce(p_patch->'keys' ? id, false) or not coalesce(p_patch->'publicLessons' ? id, false)) then
    raise exception 'Invalid workspace' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_patch->'classes', '[]'::jsonb)) c
    where (c->>'id') is null or (c->>'id') !~ '^[A-Za-z0-9_-]{1,80}$'
      or c->>'teacherId' is distinct from teacher::text
      or jsonb_typeof(c->'lessons') is distinct from 'array') then
    raise exception 'Invalid classroom' using errcode = '22023';
  end if;
  insert into pilot_private.prototype_workspaces (teacher_id) values (teacher) on conflict do nothing;
  select w.content, w.revision into stored, stored_revision
    from pilot_private.prototype_workspaces w where w.teacher_id = teacher for update;
  if stored_revision is distinct from p_revision then
    raise exception 'Workspace changed in another session' using errcode = '40001';
  end if;
  if not full_send and stored->'format' is distinct from p_patch->'format' then
    raise exception 'All lessons are needed' using errcode = 'LL001';
  end if;
  select coalesce(array_agg(x), '{}') into gone from jsonb_array_elements_text(coalesce(p_patch->'removed', '[]'::jsonb)) x;
  foreach part in array array['lessons', 'keys', 'publicLessons'] loop
    stored := stored || jsonb_build_object(part,
      (case when jsonb_typeof(stored->part) = 'object' then stored->part else '{}'::jsonb end - gone)
      || coalesce(p_patch->part, '{}'::jsonb));
  end loop;
  foreach part in array array['classes', 'materials', 'events'] loop
    stored := stored || jsonb_build_object(part, coalesce(p_patch->part,
      case when jsonb_typeof(stored->part) = 'array' then stored->part else '[]'::jsonb end));
  end loop;
  if p_patch ? 'format' then stored := stored || jsonb_build_object('format', p_patch->'format'); end if;
  if octet_length(stored::text) > 40000000 then
    raise exception 'Workspace is too large' using errcode = '54000';
  end if;
  update pilot_private.prototype_workspaces set content = stored, revision = revision + 1
    where teacher_id = teacher returning revision into stored_revision;
  return stored_revision;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_save_personal(p_content jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.pilot_setup_profile();
  if jsonb_typeof(p_content) is distinct from 'object' or octet_length(p_content::text)>2500000 then
    raise exception 'Invalid preferences' using errcode = '22023';
  end if;
  insert into pilot_private.prototype_preferences (user_id,content) values (auth.uid(),p_content)
    on conflict (user_id) do update set content = excluded.content;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    from pilot_private.workspace_core w
    cross join lateral jsonb_array_elements(w.content->'classes') c
    where w.teacher_id = actor or exists (select 1 from pilot_private.prototype_roster r
      where r.teacher_id = w.teacher_id and r.class_id = c->>'id' and r.student_id = actor)
  ),
  student_lessons as (
    select v.teacher_id, v.class_id, v.content, wl.public, x.a, x.n,
      pilot_private.prototype_lesson_state(v.teacher_id, v.content, v.class_id, x.a->>'id', actor) as state
    from visible_classes v
    cross join lateral jsonb_array_elements(v.c->'lessons') with ordinality as x(a, n)
    join pilot_private.workspace_lessons wl on wl.teacher_id = v.teacher_id and wl.lesson_id = x.a->>'id' and wl.public is not null
    where not teacher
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
      else coalesce((select jsonb_object_agg(l.a->>'id', l.public)
        from student_lessons l where l.state = 'open'), '{}'::jsonb) end,
    'classes', coalesce((select jsonb_agg(v.c || jsonb_build_object(
      'students', case when teacher then coalesce((select jsonb_agg(r.student_id)
        from pilot_private.prototype_roster r where r.teacher_id = v.teacher_id and r.class_id = v.class_id), '[]'::jsonb)
        else jsonb_build_array(actor) end,
      'lessons', case when teacher then v.c->'lessons' else coalesce((select jsonb_agg(jsonb_build_object(
          'id', l.a->'id',
          'open', l.state = 'open',
          'locked', l.state = 'locked',
          'mode', coalesce(l.a->'mode', to_jsonb(case when l.a->'open' = 'true'::jsonb then 'open' else 'closed' end)),
          'passed', l.a->'passed',
          'title', l.public->'title',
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

CREATE OR REPLACE FUNCTION public.prototype_template(p_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform pilot_private.require_teacher();
  return (select content from pilot_private.prototype_templates where template_id=p_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_test_solution(p_class text, p_lesson text, p_exercise text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  assignment record;
  marking jsonb;
  sent jsonb;
begin
  select * into assignment from pilot_private.prototype_assignment(p_class,p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode='42501'; end if;
  marking := assignment.content->'keys'->p_lesson->p_exercise;
  if marking is null or marking->>'kind' is distinct from 'auto' or marking->'final' = 'true'::jsonb
    or jsonb_typeof(marking->'rules') is distinct from 'array' or jsonb_array_length(marking->'rules') = 0
    or exists (select 1 from jsonb_array_elements(marking->'rules') r
      where r->>'field' is distinct from 's' or r->>'mode' is distinct from 'set') then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  select r.answer into sent from pilot_private.prototype_responses r
    where r.teacher_id=assignment.teacher_id and r.class_id=p_class and r.exercise_id=p_exercise and r.student_id=actor;
  if sent is null or sent->'partial' = 'true'::jsonb then
    raise exception 'Send the answer first' using errcode='42501';
  end if;
  return (select jsonb_agg(r->'expected' order by n) from jsonb_array_elements(marking->'rules') with ordinality t(r, n));
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_version()
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((
    select case when s.own_session is not null
                 and s.own_session = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
                then s.prev_mark else s.mark end
    from pilot_private.sync_marks s where s.user_id = (select auth.uid())), 0)
  + coalesce((select sum(c.mark) from pilot_private.class_marks c where c.teacher_id = (select auth.uid())), 0)::bigint;
$function$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;

alter table pilot_private.ai_checks add constraint ai_checks_pkey PRIMARY KEY (id);
alter table pilot_private.ai_settings add constraint ai_settings_pkey PRIMARY KEY (id);
alter table pilot_private.ai_teachers add constraint ai_teachers_pkey PRIMARY KEY (teacher_id);
alter table pilot_private.answer_keys add constraint answer_keys_pkey PRIMARY KEY (exercise_id);
alter table pilot_private.class_marks add constraint class_marks_pkey PRIMARY KEY (teacher_id, student_id);
alter table pilot_private.prototype_completions add constraint prototype_completions_pkey PRIMARY KEY (teacher_id, class_id, lesson_id, student_id);
alter table pilot_private.prototype_preferences add constraint prototype_preferences_pkey PRIMARY KEY (user_id);
alter table pilot_private.prototype_responses add constraint prototype_responses_pkey PRIMARY KEY (teacher_id, class_id, exercise_id, student_id);
alter table pilot_private.prototype_roster add constraint prototype_roster_pkey PRIMARY KEY (teacher_id, class_id, student_id);
alter table pilot_private.prototype_templates add constraint prototype_templates_pkey PRIMARY KEY (template_id);
alter table pilot_private.prototype_workspaces add constraint prototype_workspaces_pkey PRIMARY KEY (teacher_id);
alter table pilot_private.sync_marks add constraint sync_marks_pkey PRIMARY KEY (user_id);
alter table pilot_private.teachers add constraint teachers_pkey PRIMARY KEY (user_id);
alter table pilot_private.workspace_core add constraint workspace_core_pkey PRIMARY KEY (teacher_id);
alter table pilot_private.workspace_lessons add constraint workspace_lessons_pkey PRIMARY KEY (teacher_id, lesson_id);
alter table public.pilot_assignments add constraint pilot_assignments_pkey PRIMARY KEY (id);
alter table public.pilot_classes add constraint pilot_classes_pkey PRIMARY KEY (id);
alter table public.pilot_completions add constraint pilot_completions_pkey PRIMARY KEY (assignment_id, student_id);
alter table public.pilot_exercises add constraint pilot_exercises_pkey PRIMARY KEY (id);
alter table public.pilot_feedback add constraint pilot_feedback_pkey PRIMARY KEY (submission_id);
alter table public.pilot_lessons add constraint pilot_lessons_pkey PRIMARY KEY (id);
alter table public.pilot_memberships add constraint pilot_memberships_pkey PRIMARY KEY (class_id, student_id);
alter table public.pilot_profiles add constraint pilot_profiles_pkey PRIMARY KEY (user_id);
alter table public.pilot_submissions add constraint pilot_submissions_pkey PRIMARY KEY (id);
alter table public.pilot_assignments add constraint pilot_assignments_class_id_lesson_id_key UNIQUE (class_id, lesson_id);
alter table public.pilot_exercises add constraint pilot_exercises_lesson_id_position_key UNIQUE (lesson_id, "position");
alter table public.pilot_submissions add constraint pilot_submissions_assignment_id_exercise_id_student_id_key UNIQUE (assignment_id, exercise_id, student_id);
alter table pilot_private.ai_checks add constraint ai_checks_state_check CHECK ((state = ANY (ARRAY['queue'::text, 'work'::text, 'done'::text, 'failed'::text])));
alter table pilot_private.ai_checks add constraint ai_checks_step_check CHECK (((step >= 1) AND (step <= 3)));
alter table pilot_private.ai_settings add constraint ai_settings_id_check CHECK (id);
alter table public.pilot_completions add constraint pilot_completions_answered_count_check CHECK ((answered_count >= 0));
alter table public.pilot_completions add constraint pilot_completions_skipped_count_check CHECK ((skipped_count >= 0));
alter table public.pilot_exercises add constraint pilot_exercises_content_check CHECK ((jsonb_typeof(content) = 'object'::text));
alter table public.pilot_exercises add constraint pilot_exercises_kind_check CHECK ((kind = ANY (ARRAY['reading'::text, 'choice'::text, 'gap'::text, 'writing'::text])));
alter table public.pilot_exercises add constraint pilot_exercises_position_check CHECK (("position" > 0));
alter table public.pilot_feedback add constraint pilot_feedback_body_check CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 4000)));
alter table public.pilot_profiles add constraint pilot_profiles_display_name_check CHECK (((char_length(btrim(display_name)) >= 1) AND (char_length(btrim(display_name)) <= 80)));
alter table pilot_private.ai_checks add constraint ai_checks_student_id_fkey FOREIGN KEY (student_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.ai_checks add constraint ai_checks_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.ai_teachers add constraint ai_teachers_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.answer_keys add constraint answer_keys_exercise_id_fkey FOREIGN KEY (exercise_id) REFERENCES pilot_exercises(id) ON DELETE CASCADE;
alter table pilot_private.prototype_completions add constraint prototype_completions_student_id_fkey FOREIGN KEY (student_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.prototype_completions add constraint prototype_completions_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.prototype_preferences add constraint prototype_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.prototype_responses add constraint prototype_responses_student_id_fkey FOREIGN KEY (student_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.prototype_responses add constraint prototype_responses_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.prototype_roster add constraint prototype_roster_student_id_fkey FOREIGN KEY (student_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.prototype_roster add constraint prototype_roster_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.prototype_workspaces add constraint prototype_workspaces_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.teachers add constraint teachers_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table pilot_private.workspace_core add constraint workspace_core_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES pilot_private.prototype_workspaces(teacher_id) ON DELETE CASCADE;
alter table pilot_private.workspace_lessons add constraint workspace_lessons_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES pilot_private.prototype_workspaces(teacher_id) ON DELETE CASCADE;
alter table public.pilot_assignments add constraint pilot_assignments_class_id_fkey FOREIGN KEY (class_id) REFERENCES pilot_classes(id) ON DELETE CASCADE;
alter table public.pilot_assignments add constraint pilot_assignments_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES pilot_lessons(id);
alter table public.pilot_classes add constraint pilot_classes_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES pilot_profiles(user_id);
alter table public.pilot_completions add constraint pilot_completions_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES pilot_assignments(id) ON DELETE CASCADE;
alter table public.pilot_completions add constraint pilot_completions_student_id_fkey FOREIGN KEY (student_id) REFERENCES pilot_profiles(user_id) ON DELETE CASCADE;
alter table public.pilot_exercises add constraint pilot_exercises_lesson_id_fkey FOREIGN KEY (lesson_id) REFERENCES pilot_lessons(id) ON DELETE CASCADE;
alter table public.pilot_feedback add constraint pilot_feedback_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES pilot_submissions(id) ON DELETE CASCADE;
alter table public.pilot_lessons add constraint pilot_lessons_author_id_fkey FOREIGN KEY (author_id) REFERENCES pilot_profiles(user_id) ON DELETE SET NULL;
alter table public.pilot_memberships add constraint pilot_memberships_class_id_fkey FOREIGN KEY (class_id) REFERENCES pilot_classes(id) ON DELETE CASCADE;
alter table public.pilot_memberships add constraint pilot_memberships_student_id_fkey FOREIGN KEY (student_id) REFERENCES pilot_profiles(user_id) ON DELETE CASCADE;
alter table public.pilot_profiles add constraint pilot_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.pilot_submissions add constraint pilot_submissions_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES pilot_assignments(id) ON DELETE CASCADE;
alter table public.pilot_submissions add constraint pilot_submissions_exercise_id_fkey FOREIGN KEY (exercise_id) REFERENCES pilot_exercises(id);
alter table public.pilot_submissions add constraint pilot_submissions_student_id_fkey FOREIGN KEY (student_id) REFERENCES pilot_profiles(user_id) ON DELETE CASCADE;
CREATE INDEX ai_sends_at_idx ON pilot_private.ai_sends USING btree (at);
CREATE INDEX pilot_lessons_author_id_idx ON public.pilot_lessons USING btree (author_id);
CREATE INDEX ai_checks_teacher_idx ON pilot_private.ai_checks USING btree (teacher_id, class_id, lesson_id);
CREATE INDEX pilot_classes_teacher_id_idx ON public.pilot_classes USING btree (teacher_id);
CREATE INDEX prototype_completions_student_id_idx ON pilot_private.prototype_completions USING btree (student_id);
CREATE INDEX prototype_roster_student_id_idx ON pilot_private.prototype_roster USING btree (student_id);
CREATE INDEX ai_checks_student_idx ON pilot_private.ai_checks USING btree (student_id, class_id, lesson_id);
CREATE INDEX pilot_memberships_student_id_class_id_idx ON public.pilot_memberships USING btree (student_id, class_id);
CREATE INDEX prototype_responses_student_id_idx ON pilot_private.prototype_responses USING btree (student_id);
CREATE INDEX pilot_completions_student_id_idx ON public.pilot_completions USING btree (student_id);
CREATE INDEX pilot_assignments_lesson_id_idx ON public.pilot_assignments USING btree (lesson_id);
CREATE INDEX pilot_submissions_student_id_idx ON public.pilot_submissions USING btree (student_id);
CREATE INDEX ai_checks_queue_idx ON pilot_private.ai_checks USING btree (created_at) WHERE (state = 'queue'::text);
CREATE INDEX pilot_submissions_exercise_id_idx ON public.pilot_submissions USING btree (exercise_id);

CREATE TRIGGER sync_touch AFTER INSERT OR DELETE OR UPDATE ON pilot_private.prototype_responses FOR EACH ROW EXECUTE FUNCTION pilot_private.sync_touch();
CREATE TRIGGER sync_touch AFTER INSERT OR DELETE OR UPDATE ON pilot_private.prototype_completions FOR EACH ROW EXECUTE FUNCTION pilot_private.sync_touch();
CREATE TRIGGER sync_touch AFTER INSERT OR DELETE OR UPDATE ON pilot_private.prototype_roster FOR EACH ROW EXECUTE FUNCTION pilot_private.sync_touch();
CREATE TRIGGER sync_touch AFTER INSERT OR DELETE OR UPDATE ON pilot_private.prototype_preferences FOR EACH ROW EXECUTE FUNCTION pilot_private.sync_touch();
CREATE TRIGGER sync_touch AFTER INSERT OR DELETE OR UPDATE ON pilot_private.teachers FOR EACH ROW EXECUTE FUNCTION pilot_private.sync_touch();
CREATE TRIGGER sync_touch AFTER INSERT OR DELETE OR UPDATE ON public.pilot_profiles FOR EACH ROW EXECUTE FUNCTION pilot_private.sync_touch();
CREATE TRIGGER sync_touch AFTER INSERT OR DELETE OR UPDATE ON pilot_private.prototype_workspaces FOR EACH ROW EXECUTE FUNCTION pilot_private.sync_touch();
CREATE TRIGGER ai_forget AFTER UPDATE OF content ON pilot_private.workspace_core FOR EACH ROW EXECUTE FUNCTION pilot_private.ai_forget();
CREATE TRIGGER workspace_split AFTER INSERT OR UPDATE OF content ON pilot_private.prototype_workspaces FOR EACH ROW EXECUTE FUNCTION pilot_private.workspace_split();
alter table pilot_private.ai_checks enable row level security;
alter table pilot_private.ai_sends enable row level security;
alter table pilot_private.ai_settings enable row level security;
alter table pilot_private.ai_teachers enable row level security;
alter table pilot_private.answer_keys enable row level security;
alter table pilot_private.class_marks enable row level security;
alter table pilot_private.prototype_completions enable row level security;
alter table pilot_private.prototype_preferences enable row level security;
alter table pilot_private.prototype_responses enable row level security;
alter table pilot_private.prototype_roster enable row level security;
alter table pilot_private.prototype_templates enable row level security;
alter table pilot_private.prototype_workspaces enable row level security;
alter table pilot_private.sync_marks enable row level security;
alter table pilot_private.teachers enable row level security;
alter table pilot_private.workspace_core enable row level security;
alter table pilot_private.workspace_lessons enable row level security;
alter table public.pilot_assignments enable row level security;
alter table public.pilot_classes enable row level security;
alter table public.pilot_completions enable row level security;
alter table public.pilot_exercises enable row level security;
alter table public.pilot_feedback enable row level security;
alter table public.pilot_lessons enable row level security;
alter table public.pilot_memberships enable row level security;
alter table public.pilot_profiles enable row level security;
alter table public.pilot_submissions enable row level security;
create policy "answers delete" on storage.objects as permissive for delete to authenticated using (((bucket_id = 'answers'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
create policy "answers select" on storage.objects as permissive for select to authenticated using (((bucket_id = 'answers'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR pilot_policy.teaches_student((storage.foldername(name))[1]))));
create policy "answers insert" on storage.objects as permissive for insert to authenticated with check (((bucket_id = 'answers'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
create policy "lesson media delete" on storage.objects as permissive for delete to authenticated using (((bucket_id = 'lesson-media'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
create policy "lesson media select own" on storage.objects as permissive for select to authenticated using (((bucket_id = 'lesson-media'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
create policy "lesson media insert" on storage.objects as permissive for insert to authenticated with check (((bucket_id = 'lesson-media'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND pilot_policy.is_teacher()));
create policy "read_authored_lessons" on public.pilot_lessons as permissive for select to authenticated using ((author_id = ( SELECT auth.uid() AS uid)));
create policy "read_assigned_lessons" on public.pilot_lessons as permissive for select to authenticated using (pilot_private.reads_lesson(id));
create policy "read_own_or_student_profile" on public.pilot_profiles as permissive for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR pilot_private.reads_profile(user_id)));
create policy "read_classes" on public.pilot_classes as permissive for select to authenticated using (((teacher_id = ( SELECT auth.uid() AS uid)) OR pilot_private.enrolled(id)));
create policy "read_memberships" on public.pilot_memberships as permissive for select to authenticated using (((student_id = ( SELECT auth.uid() AS uid)) OR pilot_private.teaches(class_id)));
create policy "read_authored_exercises" on public.pilot_exercises as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM pilot_lessons l
  WHERE ((l.id = pilot_exercises.lesson_id) AND (l.author_id = ( SELECT auth.uid() AS uid))))));
create policy "read_assigned_exercises" on public.pilot_exercises as permissive for select to authenticated using (pilot_private.reads_lesson(lesson_id));
create policy "read_assignments" on public.pilot_assignments as permissive for select to authenticated using ((pilot_private.teaches(class_id) OR (is_open AND pilot_private.enrolled(class_id))));
create policy "read_submissions" on public.pilot_submissions as permissive for select to authenticated using (((student_id = ( SELECT auth.uid() AS uid)) OR pilot_private.teaches_assignment(assignment_id)));
create policy "read_feedback" on public.pilot_feedback as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM pilot_submissions s
  WHERE (s.id = pilot_feedback.submission_id))));
create policy "read_completions" on public.pilot_completions as permissive for select to authenticated using (((student_id = ( SELECT auth.uid() AS uid)) OR pilot_private.teaches_assignment(assignment_id)));

revoke all on schema pilot_policy from public, anon, authenticated, service_role;
grant usage on schema pilot_policy to authenticated;
revoke all on schema pilot_private from public, anon, authenticated, service_role;
revoke all on table pilot_private.ai_checks from public, anon, authenticated, service_role;
revoke all on table pilot_private.ai_sends from public, anon, authenticated, service_role;
revoke all on table pilot_private.ai_settings from public, anon, authenticated, service_role;
revoke all on table pilot_private.ai_teachers from public, anon, authenticated, service_role;
revoke all on table pilot_private.class_marks from public, anon, authenticated, service_role;
revoke all on table pilot_private.sync_marks from public, anon, authenticated, service_role;
revoke all on table pilot_private.workspace_core from public, anon, authenticated, service_role;
revoke all on table pilot_private.workspace_lessons from public, anon, authenticated, service_role;
revoke all on table public.pilot_assignments from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.pilot_assignments to service_role;
grant select on table public.pilot_assignments to authenticated;
revoke all on table public.pilot_classes from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.pilot_classes to service_role;
grant select on table public.pilot_classes to authenticated;
revoke all on table public.pilot_completions from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.pilot_completions to service_role;
grant select on table public.pilot_completions to authenticated;
revoke all on table public.pilot_exercises from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.pilot_exercises to service_role;
grant select on table public.pilot_exercises to authenticated;
revoke all on table public.pilot_feedback from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.pilot_feedback to service_role;
grant select on table public.pilot_feedback to authenticated;
revoke all on table public.pilot_lessons from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.pilot_lessons to service_role;
grant select on table public.pilot_lessons to authenticated;
revoke all on table public.pilot_memberships from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.pilot_memberships to service_role;
grant select on table public.pilot_memberships to authenticated;
revoke all on table public.pilot_profiles from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.pilot_profiles to service_role;
grant select on table public.pilot_profiles to authenticated;
revoke all on table public.pilot_submissions from public, anon, authenticated, service_role;
grant truncate, references, trigger, maintain on table public.pilot_submissions to service_role;
grant select on table public.pilot_submissions to authenticated;
revoke all on function pilot_policy.is_teacher() from public, anon, authenticated, service_role;
grant execute on function pilot_policy.is_teacher() to authenticated;
revoke all on function pilot_policy.teaches_student(student text) from public, anon, authenticated, service_role;
grant execute on function pilot_policy.teaches_student(student text) to authenticated;
revoke all on function pilot_private.ai_forget() from public, anon, authenticated, service_role;
revoke all on function pilot_private.ai_state(c pilot_private.ai_checks) from public, anon, authenticated, service_role;
revoke all on function pilot_private.ai_view(p_result jsonb, p_step integer) from public, anon, authenticated, service_role;
revoke all on function pilot_private.answer_text(answer jsonb) from public, anon, authenticated, service_role;
revoke all on function pilot_private.bump_sync(ids uuid[]) from public, anon, authenticated, service_role;
revoke all on function pilot_private.enrolled(class_id uuid) from public, anon, authenticated, service_role;
grant execute on function pilot_private.enrolled(class_id uuid) to authenticated;
revoke all on function pilot_private.prototype_answer_shape_ok(marking jsonb, p_value jsonb) from public, anon, authenticated, service_role;
revoke all on function pilot_private.prototype_assignment(p_class text, p_lesson text) from public, anon, authenticated, service_role;
revoke all on function pilot_private.prototype_final(p_teacher uuid, p_content jsonb, p_class text, p_lesson text, p_student uuid) from public, anon, authenticated, service_role;
revoke all on function pilot_private.prototype_int(p jsonb) from public, anon, authenticated, service_role;
revoke all on function pilot_private.prototype_lesson_passed(p_teacher uuid, p_content jsonb, p_class text, p_entry jsonb, p_student uuid) from public, anon, authenticated, service_role;
revoke all on function pilot_private.prototype_lesson_state(p_teacher uuid, p_content jsonb, p_class text, p_lesson text, p_student uuid) from public, anon, authenticated, service_role;
revoke all on function pilot_private.prototype_mark(marking jsonb, p_value jsonb) from public, anon, authenticated, service_role;
revoke all on function pilot_private.prototype_normalize(p_text text) from public, anon, authenticated, service_role;
revoke all on function pilot_private.prototype_now() from public, anon, authenticated, service_role;
revoke all on function pilot_private.prototype_sequence_fill(rule jsonb) from public, anon, authenticated, service_role;
revoke all on function pilot_private.reads_lesson(lesson_id uuid) from public, anon, authenticated, service_role;
grant execute on function pilot_private.reads_lesson(lesson_id uuid) to authenticated;
revoke all on function pilot_private.reads_profile(profile_id uuid) from public, anon, authenticated, service_role;
grant execute on function pilot_private.reads_profile(profile_id uuid) to authenticated;
revoke all on function pilot_private.require_teacher() from public, anon, authenticated, service_role;
revoke all on function pilot_private.sync_peers(person uuid) from public, anon, authenticated, service_role;
revoke all on function pilot_private.sync_touch() from public, anon, authenticated, service_role;
revoke all on function pilot_private.teaches(class_id uuid) from public, anon, authenticated, service_role;
grant execute on function pilot_private.teaches(class_id uuid) to authenticated;
revoke all on function pilot_private.teaches_assignment(assignment_id uuid) from public, anon, authenticated, service_role;
grant execute on function pilot_private.teaches_assignment(assignment_id uuid) to authenticated;
revoke all on function pilot_private.workspace_split() from public, anon, authenticated, service_role;
revoke all on function public.pilot_add_student(p_class uuid, p_email text) from public, anon, authenticated, service_role;
revoke all on function public.pilot_comment(p_submission uuid, p_body text) from public, anon, authenticated, service_role;
revoke all on function public.pilot_create_class(p_title text) from public, anon, authenticated, service_role;
revoke all on function public.pilot_create_lesson(p_title text, p_description text, p_exercises jsonb) from public, anon, authenticated, service_role;
revoke all on function public.pilot_finish(p_assignment uuid, p_allow_incomplete boolean) from public, anon, authenticated, service_role;
revoke all on function public.pilot_publish_lesson(p_class uuid, p_lesson uuid) from public, anon, authenticated, service_role;
revoke all on function public.pilot_setup_profile() from public, anon, authenticated, service_role;
grant execute on function public.pilot_setup_profile() to authenticated;
revoke all on function public.pilot_submit(p_assignment uuid, p_exercise uuid, p_answer jsonb) from public, anon, authenticated, service_role;
revoke all on function public.prototype_ai_again(p_id uuid) from public, anon, authenticated, service_role;
grant execute on function public.prototype_ai_again(p_id uuid) to service_role;
revoke all on function public.prototype_ai_allowed() from public, anon, authenticated, service_role;
grant execute on function public.prototype_ai_allowed() to authenticated;
revoke all on function public.prototype_ai_begin(p_id uuid, p_class text, p_lesson text, p_exercise text, p_text text, p_lang text) from public, anon, authenticated, service_role;
grant execute on function public.prototype_ai_begin(p_id uuid, p_class text, p_lesson text, p_exercise text, p_text text, p_lang text) to authenticated;
revoke all on function public.prototype_ai_checks(p_class text, p_lesson text, p_student uuid) from public, anon, authenticated, service_role;
grant execute on function public.prototype_ai_checks(p_class text, p_lesson text, p_student uuid) to authenticated;
revoke all on function public.prototype_ai_finish(p_id uuid, p_result jsonb, p_error text, p_usage jsonb) from public, anon, authenticated, service_role;
grant execute on function public.prototype_ai_finish(p_id uuid, p_result jsonb, p_error text, p_usage jsonb) to service_role;
revoke all on function public.prototype_ai_look(p_id uuid) from public, anon, authenticated, service_role;
grant execute on function public.prototype_ai_look(p_id uuid) to authenticated;
revoke all on function public.prototype_ai_mark(p_id uuid, p_index integer, p_off boolean) from public, anon, authenticated, service_role;
grant execute on function public.prototype_ai_mark(p_id uuid, p_index integer, p_off boolean) to authenticated;
revoke all on function public.prototype_ai_take(p_id uuid) from public, anon, authenticated, service_role;
grant execute on function public.prototype_ai_take(p_id uuid) to service_role;
revoke all on function public.prototype_class_rating(p_class text) from public, anon, authenticated, service_role;
grant execute on function public.prototype_class_rating(p_class text) to authenticated;
revoke all on function public.prototype_comment(p_class text, p_exercise text, p_student uuid, p_text text) from public, anon, authenticated, service_role;
grant execute on function public.prototype_comment(p_class text, p_exercise text, p_student uuid, p_text text) to authenticated;
revoke all on function public.prototype_enroll(p_class text, p_email text, p_student uuid, p_remove boolean) from public, anon, authenticated, service_role;
grant execute on function public.prototype_enroll(p_class text, p_email text, p_student uuid, p_remove boolean) to authenticated;
revoke all on function public.prototype_final_submit(p_class text, p_lesson text, p_exercise text, p_value jsonb) from public, anon, authenticated, service_role;
grant execute on function public.prototype_final_submit(p_class text, p_lesson text, p_exercise text, p_value jsonb) to authenticated;
revoke all on function public.prototype_finish(p_class text, p_lesson text, p_allow_incomplete boolean) from public, anon, authenticated, service_role;
grant execute on function public.prototype_finish(p_class text, p_lesson text, p_allow_incomplete boolean) to authenticated;
revoke all on function public.prototype_gap_text_try(p_class text, p_lesson text, p_exercise text, p_gap integer, p_text text) from public, anon, authenticated, service_role;
grant execute on function public.prototype_gap_text_try(p_class text, p_lesson text, p_exercise text, p_gap integer, p_text text) to authenticated;
revoke all on function public.prototype_gap_try(p_class text, p_lesson text, p_exercise text, p_gap integer, p_word integer) from public, anon, authenticated, service_role;
grant execute on function public.prototype_gap_try(p_class text, p_lesson text, p_exercise text, p_gap integer, p_word integer) to authenticated;
revoke all on function public.prototype_item_try(p_class text, p_lesson text, p_exercise text, p_item integer, p_value integer) from public, anon, authenticated, service_role;
grant execute on function public.prototype_item_try(p_class text, p_lesson text, p_exercise text, p_item integer, p_value integer) to authenticated;
revoke all on function public.prototype_lesson_answers(p_class text, p_lesson text) from public, anon, authenticated, service_role;
grant execute on function public.prototype_lesson_answers(p_class text, p_lesson text) to authenticated;
revoke all on function public.prototype_name(p_name text) from public, anon, authenticated, service_role;
grant execute on function public.prototype_name(p_name text) to authenticated;
revoke all on function public.prototype_retry_try(p_class text, p_lesson text, p_exercise text, p_value jsonb) from public, anon, authenticated, service_role;
grant execute on function public.prototype_retry_try(p_class text, p_lesson text, p_exercise text, p_value jsonb) to authenticated;
revoke all on function public.prototype_save(p_revision integer, p_content jsonb) from public, anon, authenticated, service_role;
grant execute on function public.prototype_save(p_revision integer, p_content jsonb) to authenticated;
revoke all on function public.prototype_save_part(p_revision integer, p_patch jsonb) from public, anon, authenticated, service_role;
grant execute on function public.prototype_save_part(p_revision integer, p_patch jsonb) to authenticated;
revoke all on function public.prototype_save_personal(p_content jsonb) from public, anon, authenticated, service_role;
grant execute on function public.prototype_save_personal(p_content jsonb) to authenticated;
revoke all on function public.prototype_state() from public, anon, authenticated, service_role;
grant execute on function public.prototype_state() to authenticated;
revoke all on function public.prototype_submit(p_class text, p_lesson text, p_exercise text, p_value jsonb) from public, anon, authenticated, service_role;
grant execute on function public.prototype_submit(p_class text, p_lesson text, p_exercise text, p_value jsonb) to authenticated;
revoke all on function public.prototype_template(p_id text) from public, anon, authenticated, service_role;
grant execute on function public.prototype_template(p_id text) to authenticated;
revoke all on function public.prototype_test_solution(p_class text, p_lesson text, p_exercise text) from public, anon, authenticated, service_role;
grant execute on function public.prototype_test_solution(p_class text, p_lesson text, p_exercise text) to authenticated;
revoke all on function public.prototype_version() from public, anon, authenticated, service_role;
grant execute on function public.prototype_version() to authenticated;
revoke all on function public.rls_auto_enable() from public, anon, authenticated, service_role;

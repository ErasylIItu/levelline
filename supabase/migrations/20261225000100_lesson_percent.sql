-- 2026-12-25. LIVE since 2026-12-25 (r86), applied as lesson_percent. The next lesson opens by the percent of the whole lesson (decision of the owner, 2026-12-25).
--   * Every question checked by the site is 1 point; an essay, a recording or a photo is 5 points as soon as it is sent; a game is 1.
--     A question that was not answered gives nothing. The best result of every exercise counts.
--   * The admin sets the percent for a course or for one group; classes[].need holds the result (written by roles.js), 80 without it.
--     0 = without a percent: the lesson is passed when the student finishes it, as before.
--   * A final test, when the lesson has one, must still be passed; its questions count in the percent too.
--   * Without a limit of attempts: prototype_redo opens a finished exercise again, the best result stays.
--   * A lesson that was once passed stays passed, whatever happens later to the percent or to the lesson.

-- 1. Points -----------------------------------------------------------------------------------------
create or replace function pilot_private.key_points(k jsonb) returns integer language sql immutable set search_path to '' as $$
  select case k->>'kind' when 'review' then 5 when 'game' then 1
    when 'auto' then case when jsonb_typeof(k->'rules') = 'array' then jsonb_array_length(k->'rules') else 0 end else 0 end
$$;
create or replace function pilot_private.keys_points(ks jsonb) returns integer language sql immutable set search_path to '' as $$
  select coalesce(sum(pilot_private.key_points(e.value)), 0)::integer from jsonb_each(case when jsonb_typeof(ks) = 'object' then ks else '{}'::jsonb end) e
$$;
create or replace function pilot_private.keys_list(ks jsonb) returns text[] language sql immutable set search_path to '' as $$
  select coalesce(array_agg(e.key), '{}') from jsonb_object_keys(case when jsonb_typeof(ks) = 'object' then ks else '{}'::jsonb end) e(key)
$$;
create or replace function pilot_private.answer_points(k jsonb, a jsonb) returns integer language sql immutable set search_path to '' as $$
  select case
    when a is null then 0
    when k->>'kind' = 'review' then case when a->'review' = 'true'::jsonb then 5 else 0 end
    when k->>'kind' = 'game' then case when a->'done' = 'true'::jsonb then 1 else 0 end
    when k->'final' = 'true'::jsonb then case when a->'final' = 'true'::jsonb then coalesce(pilot_private.prototype_int(a->'best'), 0) else 0 end
    when jsonb_typeof(a->'items') = 'array' then (select count(*) from jsonb_array_elements(a->'items') i where i.value = 'true'::jsonb)::integer
    when jsonb_typeof(a->'gaps') = 'array' then (select count(*) from jsonb_array_elements(a->'gaps') g where g.value->'ok' = 'true'::jsonb)::integer
    else 0 end
$$;
-- best = { exercise: points }; questions removed from the lesson later do not count.
create or replace function pilot_private.best_points(ks jsonb, best jsonb) returns integer language sql immutable set search_path to '' as $$
  select coalesce(sum(least(pilot_private.key_points(ks->b.key), (b.value #>> '{}')::integer)), 0)::integer
  from jsonb_each(coalesce(best, '{}'::jsonb)) b where ks ? b.key
$$;

alter table pilot_private.workspace_lessons
  add column if not exists points integer generated always as (pilot_private.keys_points(keys)) stored,
  add column if not exists ex_ids text[] generated always as (pilot_private.keys_list(keys)) stored;

create table if not exists pilot_private.lesson_scores (
  teacher_id uuid not null,
  class_id text not null,
  lesson_id text not null,
  student_id uuid not null references auth.users(id) on delete cascade,
  best jsonb not null default '{}'::jsonb,
  got integer not null default 0,
  total integer not null default 0,
  passed_at timestamptz,
  changed_at timestamptz not null default clock_timestamp(),
  primary key (teacher_id, class_id, lesson_id, student_id)
);
create index if not exists lesson_scores_student_idx on pilot_private.lesson_scores (student_id);
create index if not exists lesson_scores_changed_idx on pilot_private.lesson_scores (teacher_id, changed_at);
create index if not exists lesson_scores_lesson_idx on pilot_private.lesson_scores (teacher_id, lesson_id);
alter table pilot_private.lesson_scores enable row level security;
revoke all on pilot_private.lesson_scores from public, anon, authenticated;

-- The percent of a group.
create or replace function pilot_private.class_need(p_classes jsonb, p_class text) returns integer language sql immutable set search_path to '' as $$
  -- greatest() skips a null: without a setting the inner query must give null, not 0
  select coalesce((select case when jsonb_typeof(c->'need') = 'number' then least(greatest(pilot_private.prototype_int(c->'need'), 0), 100) end
    from jsonb_array_elements(case when jsonb_typeof(p_classes) = 'array' then p_classes else '[]'::jsonb end) c where c->>'id' = p_class limit 1), 80)
$$;

-- 2. The score follows the answers --------------------------------------------------------------------
create or replace function pilot_private.score_answer() returns trigger
language plpgsql security definer set search_path to '' as $$
declare l record; need integer; pts integer;
begin
  select pilot_private.class_need(w.content->'classes', new.class_id) into need from pilot_private.workspace_core w where w.teacher_id = new.teacher_id;
  for l in select x.lesson_id, x.keys, x.points from pilot_private.workspace_lessons x where x.teacher_id = new.teacher_id and new.exercise_id = any(x.ex_ids) loop
    pts := pilot_private.answer_points(l.keys->new.exercise_id, new.answer);
    insert into pilot_private.lesson_scores as s (teacher_id, class_id, lesson_id, student_id, best)
      values (new.teacher_id, new.class_id, l.lesson_id, new.student_id, jsonb_build_object(new.exercise_id, pts))
      on conflict (teacher_id, class_id, lesson_id, student_id) do update
        set best = s.best || jsonb_build_object(new.exercise_id, greatest(pts, coalesce((s.best->>new.exercise_id)::integer, 0)));
    update pilot_private.lesson_scores s set got = g.n, total = l.points, changed_at = clock_timestamp(),
        passed_at = coalesce(s.passed_at, case when need > 0 and l.points > 0 and g.n * 100 >= need * l.points then now() end)
      from (select pilot_private.best_points(l.keys, x.best) as n from pilot_private.lesson_scores x
        where x.teacher_id = new.teacher_id and x.class_id = new.class_id and x.lesson_id = l.lesson_id and x.student_id = new.student_id) g
      where s.teacher_id = new.teacher_id and s.class_id = new.class_id and s.lesson_id = l.lesson_id and s.student_id = new.student_id;
  end loop;
  return null;
end;
$$;
drop trigger if exists score_answer on pilot_private.prototype_responses;
create trigger score_answer after insert or update of answer on pilot_private.prototype_responses
  for each row execute function pilot_private.score_answer();

-- The admin changed the questions of a lesson: the points of everybody who has answered are counted again.
create or replace function pilot_private.score_lesson() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  update pilot_private.lesson_scores s set got = pilot_private.best_points(new.keys, s.best), total = new.points, changed_at = clock_timestamp()
    where s.teacher_id = new.teacher_id and s.lesson_id = new.lesson_id;
  return null;
end;
$$;
drop trigger if exists score_lesson on pilot_private.workspace_lessons;
create trigger score_lesson after update on pilot_private.workspace_lessons
  for each row when (old.keys is distinct from new.keys) execute function pilot_private.score_lesson();

-- 3. Is the lesson passed ------------------------------------------------------------------------------
create or replace function pilot_private.prototype_lesson_passed(p_teacher uuid, p_content jsonb, p_class text, p_entry jsonb, p_student uuid)
returns boolean language plpgsql stable set search_path to '' as $function$
declare
  final jsonb;
  need integer;
  s record;
begin
  -- The teacher marked the lesson passed for the whole class.
  if p_entry->'passed' is not null and p_entry->'passed' <> 'null'::jsonb and p_entry->'passed' <> 'false'::jsonb then return true; end if;
  final := pilot_private.prototype_final(p_teacher, p_content, p_class, p_entry->>'id', p_student);
  if final is not null and final->'passed' is distinct from 'true'::jsonb then return false; end if;
  need := pilot_private.class_need(p_content->'classes', p_class);
  if final is not null and need = 0 then return true; end if;
  select x.got, x.total, x.passed_at into s from pilot_private.lesson_scores x
    where x.teacher_id = p_teacher and x.class_id = p_class and x.lesson_id = p_entry->>'id' and x.student_id = p_student;
  if s.passed_at is not null or need > 0 and s.total > 0 and s.got * 100 >= need * s.total then return true; end if;
  return exists (select 1 from pilot_private.prototype_completions c
    where c.teacher_id = p_teacher and c.class_id = p_class and c.lesson_id = p_entry->>'id' and c.student_id = p_student);
end;
$function$;

-- [points, all points, 1 when passed for good] for the pages; null before the first answer.
create or replace function pilot_private.score_row(p_teacher uuid, p_class text, p_lesson text, p_student uuid) returns jsonb
language sql stable set search_path to '' as $$
  select jsonb_build_array(x.got, x.total, (x.passed_at is not null)::integer) from pilot_private.lesson_scores x
  where x.teacher_id = p_teacher and x.class_id = p_class and x.lesson_id = p_lesson and x.student_id = p_student
$$;
-- { group: { student: { lesson: [points, all, passed] } } }, text for speed.
create or replace function pilot_private.scores_tree(p_desk uuid, p_groups text[], p_since timestamptz) returns json
language sql stable set search_path to '' as $$
  select coalesce(json_object_agg(z.class_id, z.x), '{}'::json) from (
    select class_id, ('{' || string_agg('"' || student_id || '":{' || x || '}', ',') || '}')::json as x from (
      select s.class_id, s.student_id, string_agg(to_json(s.lesson_id)::text || ':[' || s.got || ',' || s.total || ',' || (s.passed_at is not null)::integer || ']', ',') as x
      from pilot_private.lesson_scores s where s.teacher_id = p_desk and s.class_id = any(p_groups) and (p_since is null or s.changed_at >= p_since)
      group by 1, 2) p group by 1) z
$$;

-- What the student sees in the lesson: the points of every exercise and the percent that is needed.
create or replace function public.prototype_lesson_score(p_class text, p_lesson text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
  owner uuid;
  content jsonb;
  entry jsonb;
  l record;
  s record;
begin
  select w.teacher_id, w.content into owner, content from pilot_private.prototype_roster r
    join pilot_private.workspace_core w on w.teacher_id = r.teacher_id where r.class_id = p_class and r.student_id = actor
      and pilot_private.prototype_lesson_state(w.teacher_id, w.content, p_class, p_lesson, actor) = 'open' limit 1;
  if owner is null then raise exception 'Assignment access denied' using errcode = '42501'; end if;
  select x.a into entry from jsonb_array_elements(content->'classes') c cross join lateral jsonb_array_elements(c->'lessons') x(a)
    where c->>'id' = p_class and x.a->>'id' = p_lesson limit 1;
  select x.keys, x.points into l from pilot_private.workspace_lessons x where x.teacher_id = owner and x.lesson_id = p_lesson;
  select x.got, x.best into s from pilot_private.lesson_scores x
    where x.teacher_id = owner and x.class_id = p_class and x.lesson_id = p_lesson and x.student_id = actor;
  return jsonb_build_object('got', coalesce(s.got, 0), 'total', coalesce(l.points, 0), 'need', pilot_private.class_need(content->'classes', p_class),
    'passed', pilot_private.prototype_lesson_passed(owner, content, p_class, entry, actor),
    'ex', (select coalesce(jsonb_object_agg(e.key, jsonb_build_array(least(coalesce((s.best->>e.key)::integer, 0), pilot_private.key_points(e.value)), pilot_private.key_points(e.value))), '{}'::jsonb)
      from jsonb_each(coalesce(l.keys, '{}'::jsonb)) e where pilot_private.key_points(e.value) > 0));
end;
$$;

-- 4. Doing an exercise once more. The answer becomes an empty unfinished one, so the usual functions accept a new one.
create or replace function public.prototype_redo(p_class text, p_lesson text, p_exercise text) returns boolean
language plpgsql security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
  assignment record;
  marking jsonb;
begin
  select * into assignment from pilot_private.prototype_assignment(p_class, p_lesson);
  if not found then raise exception 'Assignment access denied' using errcode = '42501'; end if;
  if not pilot_private.term_open(assignment.teacher_id, actor) then raise exception 'Access to the course is closed' using errcode = '42501'; end if;
  if not pilot_private.device_ok() then raise exception 'Signed in on another device' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|', actor, assignment.teacher_id, p_class, p_lesson), 0));
  if exists (select 1 from pilot_private.prototype_completions c where c.teacher_id = assignment.teacher_id
      and c.class_id = p_class and c.lesson_id = p_lesson and c.student_id = actor) then
    raise exception 'Lesson already completed' using errcode = '23514';
  end if;
  marking := assignment.content->'keys'->p_lesson->p_exercise;
  if marking->>'kind' is distinct from 'auto' or marking->'final' = 'true'::jsonb then raise exception 'Invalid response' using errcode = '22023'; end if;
  update pilot_private.prototype_responses r
    set answer = jsonb_build_object('again', true, 'partial', true, 'v', '{}'::jsonb, 'at', pilot_private.prototype_now())
    where r.teacher_id = assignment.teacher_id and r.class_id = p_class and r.exercise_id = p_exercise and r.student_id = actor
      and r.answer->'partial' is distinct from 'true'::jsonb and r.answer->'ok' is distinct from 'true'::jsonb;
  return found;
end;
$$;

-- 5. Small additions to the functions that exist ---------------------------------------------------------
do $do$
declare
  t text[];
  body text;
begin
  foreach t slice 1 in array array[
    -- a new answer after prototype_redo
    ['public.prototype_submit(text,text,text,jsonb)', $a$if not again and submitted->'ai' is distinct from 'true'::jsonb then return submitted; end if;$a$,
      $a$if not again and submitted->'ai' is distinct from 'true'::jsonb and submitted->'again' is distinct from 'true'::jsonb then return submitted; end if;$a$],
    ['public.prototype_submit(text,text,text,jsonb)', $a$or pilot_private.prototype_responses.answer->'redo' = 'true'::jsonb;$a$,
      $a$or pilot_private.prototype_responses.answer->'redo' = 'true'::jsonb or pilot_private.prototype_responses.answer->'again' = 'true'::jsonb;$a$],
    -- a lesson below the percent cannot be finished: finishing closes the answers for good
    ['public.prototype_finish(text,text,boolean)', $a$    insert into pilot_private.prototype_completions$a$,
      $a$    if exists (select 1 from pilot_private.workspace_core w cross join lateral jsonb_array_elements(w.content->'classes') c cross join lateral jsonb_array_elements(c->'lessons') e
          join pilot_private.workspace_lessons l on l.teacher_id = w.teacher_id and l.lesson_id = p_lesson
          left join pilot_private.lesson_scores s on s.teacher_id = w.teacher_id and s.class_id = p_class and s.lesson_id = p_lesson and s.student_id = actor
          where w.teacher_id = assignment.teacher_id and c->>'id' = p_class and e->>'id' = p_lesson and l.points > 0 and s.passed_at is null
            and coalesce(e->'passed', 'null'::jsonb) in ('null'::jsonb, 'false'::jsonb)
            and coalesce(s.got, 0) * 100 < pilot_private.class_need(w.content->'classes', p_class) * l.points) then
      raise exception 'Lesson percent is too low' using errcode='23514';
    end if;
    insert into pilot_private.prototype_completions$a$],
    ['pilot_private.state_for(jsonb)', $a$pilot_private.prototype_final(l.teacher_id, l.content, l.class_id, l.a->>'id', actor)$a$,
      $a$pilot_private.prototype_final(l.teacher_id, l.content, l.class_id, l.a->>'id', actor),
          'score', pilot_private.score_row(l.teacher_id, l.class_id, l.a->>'id', actor),
          'won', pilot_private.prototype_lesson_passed(l.teacher_id, l.content, l.class_id, l.a, actor)$a$],
    ['pilot_private.state_for(jsonb)', $a$    'coldLessons', case when light$a$,
      $a$    'scores', case when staff and not light then pilot_private.scores_tree(desk, array(select v.class_id from visible_classes v), null)::jsonb else '{}'::jsonb end,
    'coldLessons', case when light$a$],
    ['pilot_private.answers_light(bigint,text[])', $a$    select json_build_object('at', stamp,$a$,
      $a$    select json_build_object('at', stamp, 'scores', pilot_private.scores_tree(desk, groups, since),$a$],
    ['pilot_private.answers_light(bigint,text[])', $a$'at', stamp, 'full', true,$a$,
      $a$'at', stamp, 'full', true, 'scores', pilot_private.scores_tree(desk, groups, null),$a$],
    -- the points go with the student to another group and with the workspace to another admin
    ['public.prototype_move_student(text,text,uuid)', $a$  delete from pilot_private.lesson_reviews n where$a$,
      $a$  update pilot_private.lesson_scores n set passed_at = coalesce(n.passed_at, o.passed_at), changed_at = clock_timestamp(), got = greatest(n.got, o.got),
      best = n.best || (select coalesce(jsonb_object_agg(b.key, greatest((b.value #>> '{}')::integer, coalesce((n.best->>b.key)::integer, 0))), '{}'::jsonb) from jsonb_each(o.best) b)
    from pilot_private.lesson_scores o where n.teacher_id = teacher and n.class_id = p_to and n.student_id = p_student
      and o.teacher_id = teacher and o.class_id = p_from and o.student_id = p_student and o.lesson_id = n.lesson_id;
  update pilot_private.lesson_scores n set got = pilot_private.best_points(l.keys, n.best) from pilot_private.workspace_lessons l
    where n.teacher_id = teacher and n.class_id = p_to and n.student_id = p_student and l.teacher_id = teacher and l.lesson_id = n.lesson_id;
  delete from pilot_private.lesson_scores o where o.teacher_id = teacher and o.class_id = p_from and o.student_id = p_student
    and exists (select 1 from pilot_private.lesson_scores n where n.teacher_id = teacher and n.class_id = p_to and n.student_id = p_student and n.lesson_id = o.lesson_id);
  update pilot_private.lesson_scores set class_id = p_to, changed_at = clock_timestamp() where teacher_id = teacher and class_id = p_from and student_id = p_student;
  delete from pilot_private.lesson_reviews n where$a$],
    ['pilot_private.desk_move(uuid,uuid)', $a$  update pilot_private.lesson_reviews set teacher_id = heir where teacher_id = old;$a$,
      $a$  update pilot_private.lesson_reviews set teacher_id = heir where teacher_id = old;
  delete from pilot_private.lesson_scores h using pilot_private.lesson_scores o where h.teacher_id = heir and o.teacher_id = old
    and h.class_id = o.class_id and h.lesson_id = o.lesson_id and h.student_id = o.student_id;
  update pilot_private.lesson_scores set teacher_id = heir where teacher_id = old;$a$]
  ] loop
    body := pg_get_functiondef(t[1]::regprocedure);
    if (length(body) - length(replace(body, t[2], ''))) / length(t[2]) <> 1 then raise exception 'lesson_percent: % is not as expected: %', t[1], t[2]; end if;
    execute replace(body, t[2], t[3]);
  end loop;
end $do$;

-- 6. What was answered before today; a lesson passed by the old rules stays passed. ------------------------
insert into pilot_private.lesson_scores (teacher_id, class_id, lesson_id, student_id, best)
  select r.teacher_id, r.class_id, l.lesson_id, r.student_id, jsonb_object_agg(r.exercise_id, pilot_private.answer_points(l.keys->r.exercise_id, r.answer))
  from pilot_private.prototype_responses r join pilot_private.workspace_lessons l on l.teacher_id = r.teacher_id and r.exercise_id = any(l.ex_ids)
  group by 1, 2, 3, 4 on conflict do nothing;
update pilot_private.lesson_scores s set got = pilot_private.best_points(l.keys, s.best), total = l.points
  from pilot_private.workspace_lessons l where l.teacher_id = s.teacher_id and l.lesson_id = s.lesson_id;
update pilot_private.lesson_scores s set passed_at = now() from pilot_private.workspace_core w
  where w.teacher_id = s.teacher_id and pilot_private.prototype_final(s.teacher_id, w.content, s.class_id, s.lesson_id, s.student_id)->'passed' = 'true'::jsonb;

revoke all on function pilot_private.key_points(jsonb), pilot_private.keys_points(jsonb), pilot_private.keys_list(jsonb), pilot_private.answer_points(jsonb, jsonb),
  pilot_private.best_points(jsonb, jsonb), pilot_private.class_need(jsonb, text), pilot_private.score_answer(), pilot_private.score_lesson(),
  pilot_private.score_row(uuid, text, text, uuid), pilot_private.scores_tree(uuid, text[], timestamptz) from public, anon, authenticated;
revoke all on function public.prototype_lesson_score(text, text), public.prototype_redo(text, text, text) from public, anon;
grant execute on function public.prototype_lesson_score(text, text), public.prototype_redo(text, text, text) to authenticated;

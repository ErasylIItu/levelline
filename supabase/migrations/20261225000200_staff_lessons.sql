-- 2026-12-25. LIVE since 2026-12-25, applied as staff_lessons (the site files did not change, r87). Old functions: pilot_private.backup_r87_functions.
-- The page of an admin (and of a curator) no longer makes the database unpack every lesson.
--
-- Unchanged lessons were not sent before either (the browser keeps them, 20261222000100_state_lean.sql), but to find out what had changed
-- the database unpacked the whole workspace and counted the md5 of every lesson, at every refresh of every open page. The counters of answers
-- unpacked it once more for each part of the groups. With 300 lessons (6 MB) that is 0.4 s of work each time.
-- Now the same trigger that cuts the workspace for students (20261213000100_workspace_pieces.sql) keeps two more pieces:
--   workspace_full   one row a lesson as staff see it (with the answers), its md5 and its list of exercises
--   workspace_rest   courses, materials, events: everything that is not a lesson or a group
-- prototype_workspaces stays the only place that is written. What the pages get does not change.

create or replace function pilot_private.lesson_exs(p_body jsonb) returns jsonb
 language sql immutable set search_path to '' as $$
  select coalesce(jsonb_agg((select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb) from jsonb_each(e.value) f where f.key in ('id', 'hidden')) order by s.n, e.n), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_body->'sections') = 'array' then p_body->'sections' else '[]' end) with ordinality s(value, n)
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value->'ex') = 'array' then s.value->'ex' else '[]' end) with ordinality e(value, n)
  where jsonb_typeof(e.value) = 'object'
$$;
revoke all on function pilot_private.lesson_exs(jsonb) from public, anon, authenticated;

create table if not exists pilot_private.workspace_full (
  teacher_id uuid not null references pilot_private.prototype_workspaces(teacher_id) on delete cascade,
  lesson_id text not null,
  body jsonb not null,
  hash text generated always as (md5(body::text)) stored,
  exs jsonb generated always as (pilot_private.lesson_exs(body)) stored,
  primary key (teacher_id, lesson_id)
);
create table if not exists pilot_private.workspace_rest (
  teacher_id uuid primary key references pilot_private.prototype_workspaces(teacher_id) on delete cascade,
  content jsonb not null
);
alter table pilot_private.workspace_full enable row level security;
alter table pilot_private.workspace_rest enable row level security;
revoke all on pilot_private.workspace_full, pilot_private.workspace_rest from public, anon, authenticated;

create or replace function pilot_private.workspace_split_full() returns trigger
 language plpgsql security definer set search_path to '' as $function$
declare
  lessons jsonb := case when jsonb_typeof(new.content->'lessons') = 'object' then new.content->'lessons' else '{}'::jsonb end;
begin
  insert into pilot_private.workspace_rest as r (teacher_id, content)
    values (new.teacher_id, new.content - array['lessons', 'keys', 'publicLessons', 'classes'])
    on conflict (teacher_id) do update set content = excluded.content where r.content is distinct from excluded.content;
  delete from pilot_private.workspace_full w where w.teacher_id = new.teacher_id and not (lessons ? w.lesson_id);
  insert into pilot_private.workspace_full as w (teacher_id, lesson_id, body)
    -- Only the changed ones: a row that is offered gets its md5 counted even when nothing is written in the end.
    select new.teacher_id, l.key, l.value from jsonb_each(lessons) l
      left join pilot_private.workspace_full f on f.teacher_id = new.teacher_id and f.lesson_id = l.key
      where f.body is distinct from l.value
    on conflict (teacher_id, lesson_id) do update set body = excluded.body;
  return null;
end;
$function$;
revoke all on function pilot_private.workspace_split_full() from public, anon, authenticated;

drop trigger if exists workspace_split_full on pilot_private.prototype_workspaces;
create trigger workspace_split_full after insert or update of content on pilot_private.prototype_workspaces
  for each row execute function pilot_private.workspace_split_full();

-- Fill the pieces for the workspaces that already exist. prototype_workspaces itself is not touched: open pages notice nothing.
lock table pilot_private.prototype_workspaces in share row exclusive mode;
insert into pilot_private.workspace_rest (teacher_id, content)
  select w.teacher_id, w.content - array['lessons', 'keys', 'publicLessons', 'classes'] from pilot_private.prototype_workspaces w
  on conflict (teacher_id) do update set content = excluded.content;
insert into pilot_private.workspace_full (teacher_id, lesson_id, body)
  select w.teacher_id, l.key, l.value from pilot_private.prototype_workspaces w
  cross join lateral jsonb_each(case when jsonb_typeof(w.content->'lessons') = 'object' then w.content->'lessons' else '{}' end) l
  on conflict (teacher_id, lesson_id) do update set body = excluded.body;

-- The readers. Only the places that took the lessons, the rest of each function stays as it is.
do $patch$
declare
  t text[];
  body text;
begin
  foreach t slice 1 in array array[
    -- exercises of all lessons
    ['pilot_private.state_for(jsonb)', $a$select w.teacher_id, l.key as lesson_id, e->>'id' as exercise_id, (e->'hidden') = 'true'::jsonb as hidden
    from pilot_private.prototype_workspaces w
    cross join lateral jsonb_each(case when jsonb_typeof(w.content->'lessons') = 'object' then w.content->'lessons' else '{}' end) l
    cross join lateral jsonb_array_elements(case when jsonb_typeof(l.value->'sections') = 'array' then l.value->'sections' else '[]' end) s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'ex') = 'array' then s->'ex' else '[]' end) e
    where$a$, $b$select w.teacher_id, w.lesson_id, e->>'id' as exercise_id, (e->'hidden') = 'true'::jsonb as hidden
    from pilot_private.workspace_full w cross join lateral jsonb_array_elements(w.exs) e
    where$b$],
    ['pilot_private.answers_light(bigint, text[])', $a$select distinct on (e->>'id') l.key as lesson_id, e->>'id' as exercise_id, (e->'hidden') = 'true'::jsonb as hidden
    from pilot_private.prototype_workspaces w
    cross join lateral jsonb_each(case when jsonb_typeof(w.content->'lessons') = 'object' then w.content->'lessons' else '{}' end) l
    cross join lateral jsonb_array_elements(case when jsonb_typeof(l.value->'sections') = 'array' then l.value->'sections' else '[]' end) s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'ex') = 'array' then s->'ex' else '[]' end) e
    where$a$, $b$select distinct on (e->>'id') w.lesson_id, e->>'id' as exercise_id, (e->'hidden') = 'true'::jsonb as hidden
    from pilot_private.workspace_full w cross join lateral jsonb_array_elements(w.exs) e
    where$b$],
    ['public.prototype_lesson_answers(text, text)', $a$from pilot_private.prototype_workspaces w
    cross join lateral jsonb_array_elements(case when jsonb_typeof(w.content->'lessons'->p_lesson->'sections') = 'array'
      then w.content->'lessons'->p_lesson->'sections' else '[]' end) s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'ex') = 'array' then s->'ex' else '[]' end) e
    where$a$, $b$from pilot_private.workspace_full w cross join lateral jsonb_array_elements(w.exs) e
    where w.lesson_id = p_lesson and$b$],
    -- courses, materials, events
    ['pilot_private.state_for(jsonb)', $a$select content->'course' from pilot_private.prototype_workspaces$a$, $b$select content->'course' from pilot_private.workspace_rest$b$],
    ['pilot_private.state_for(jsonb)', $a$select content->'materials' from pilot_private.prototype_workspaces$a$, $b$select content->'materials' from pilot_private.workspace_rest$b$],
    ['pilot_private.state_for(jsonb)', $a$from pilot_private.prototype_workspaces w cross join lateral jsonb_array_elements(w.content->'materials')$a$, $b$from pilot_private.workspace_rest w cross join lateral jsonb_array_elements(w.content->'materials')$b$],
    ['pilot_private.state_for(jsonb)', $a$select content->'events' from pilot_private.prototype_workspaces$a$, $b$select content->'events' from pilot_private.workspace_rest$b$],
    -- the lessons of staff: only those the browser does not have (p_have null, an old page: all of them)
    ['pilot_private.state_for(jsonb)', $a$'lessons', case when teacher then coalesce((select content->'lessons' from pilot_private.prototype_workspaces where teacher_id = desk), '{}'::jsonb)
      when staff then coalesce((select jsonb_object_agg(l.key, l.value) from pilot_private.prototype_workspaces w cross join lateral jsonb_each(w.content->'lessons') l
        where w.teacher_id = desk and l.key in (select c.id from curator_lessons c)), '{}'::jsonb)$a$,
      $b$'lessons', case when staff then coalesce((select jsonb_object_agg(f.lesson_id, f.body) from pilot_private.workspace_full f
        where f.teacher_id = desk and (teacher or f.lesson_id in (select c.id from curator_lessons c)) and (p_have->>f.lesson_id) is distinct from f.hash), '{}'::jsonb)$b$],
    ['pilot_private.state_for(jsonb)', $a$case when staff or p_have is null then '{}'::jsonb else ($a$, $b$case when p_have is null then '{}'::jsonb
    when staff then (select jsonb_build_object(
      'lessonsKept', coalesce(jsonb_agg(f.lesson_id) filter (where (p_have->>f.lesson_id) is not distinct from f.hash), '[]'::jsonb),
      'lessonHash', coalesce(jsonb_object_agg(f.lesson_id, f.hash) filter (where (p_have->>f.lesson_id) is distinct from f.hash), '{}'::jsonb))
      from pilot_private.workspace_full f where f.teacher_id = desk and (teacher or f.lesson_id in (select c.id from curator_lessons c)))
    else ($b$]
  ] loop
    body := replace(pg_get_functiondef(t[1]::regprocedure), E'\r', '');
    if (length(body) - length(replace(body, t[2], ''))) / length(t[2]) <> 1 then raise exception 'staff_lessons: % is not as expected: %', t[1], t[2]; end if;
    execute replace(body, t[2], t[3]);
  end loop;
end $patch$;

-- Both sides are ready now, nothing is left to compare here.
create or replace function public.prototype_state_lean(p_have jsonb default '{}'::jsonb) returns jsonb
 language sql security definer set search_path to '' as $$
  select pilot_private.state_for(case when jsonb_typeof(p_have) = 'object' then p_have else '{}'::jsonb end) $$;
revoke all on function public.prototype_state_lean(jsonb) from public, anon;
grant execute on function public.prototype_state_lean(jsonb) to authenticated;

-- 2026-12-23. LIVE since 2026-12-23 (r83), applied as answers_part.
-- The first opening of a big workspace asked for the outcome of all answers at once: 1000 students, 350,000 answers, 25 MB, about 4 s,
-- 6-7 s when ten admins came in together (the database stops a request after 8 s). Now the page may ask group by group.
-- The counting itself is not changed and exists once: prototype_answers_light (as before) and prototype_answers_part (new) share it.
-- Every group is counted on its own there, so the parts together are exactly the whole.
create or replace function pilot_private.answers_light(p_since bigint, p_groups text[])
returns json
language plpgsql
security definer
set search_path to ''
set work_mem to '64MB'
as $$
declare
  actor uuid := auth.uid();
  account record;
  teacher boolean;
  desk uuid;
  groups text[];
  stamp bigint := (extract(epoch from now()) * 1000)::bigint;
  since timestamptz := to_timestamp(p_since / 1000.0) - interval '2 minutes';
  cutoff bigint := (extract(epoch from now() - interval '30 days') * 1000)::bigint;
  result json;
begin
  select * into account from public.pilot_setup_profile();
  teacher := account.is_teacher;
  if not coalesce(teacher, false) and not exists (select 1 from pilot_private.curators x where x.user_id = actor) then
    raise exception 'Staff access required' using errcode = '42501';
  end if;
  desk := coalesce(pilot_private.desk_of(actor),
    (select g.teacher_id from pilot_private.group_curators g where g.user_id = actor order by g.added_at limit 1));
  groups := array(select c->>'id' from pilot_private.workspace_core w cross join lateral jsonb_array_elements(w.content->'classes') c
    where w.teacher_id = desk and (teacher or exists (select 1 from pilot_private.group_curators g
      where g.teacher_id = desk and g.class_id = c->>'id' and g.user_id = actor)));
  -- Only among the groups this person may see: a foreign group in p_groups gives nothing.
  if p_groups is not null then groups := array(select x from unnest(groups) x where x = any(p_groups)); end if;
  if p_since is not null then
    with r as materialized (
      select x.class_id, x.student_id, x.exercise_id, x.lite, x.comment from pilot_private.prototype_responses x
      where x.teacher_id = desk and x.changed_at >= since and x.class_id = any(groups)
    )
    select json_build_object('at', stamp,
      'count', (select count(*) from pilot_private.prototype_responses x where x.teacher_id = desk and x.class_id = any(groups)),
      'doneCount', (select count(*) from pilot_private.prototype_completions x where x.teacher_id = desk and x.class_id = any(groups)),
      'lite', coalesce((select json_object_agg(concat_ws('|', student_id, class_id, exercise_id), lite) from r), '{}'::json),
      'comments', coalesce((select json_object_agg(concat_ws('|', student_id, class_id, exercise_id), comment) from r where comment is not null), '{}'::json),
      'done', coalesce((select json_object_agg(concat_ws('|', x.student_id, x.class_id, x.lesson_id), (extract(epoch from x.finished_at) * 1000)::bigint)
        from pilot_private.prototype_completions x where x.teacher_id = desk and x.class_id = any(groups) and x.finished_at >= since), '{}'::json))
    into result;
    return result;
  end if;
  with ex_map as materialized (
    select distinct on (e->>'id') l.key as lesson_id, e->>'id' as exercise_id, (e->'hidden') = 'true'::jsonb as hidden
    from pilot_private.prototype_workspaces w
    cross join lateral jsonb_each(case when jsonb_typeof(w.content->'lessons') = 'object' then w.content->'lessons' else '{}' end) l
    cross join lateral jsonb_array_elements(case when jsonb_typeof(l.value->'sections') = 'array' then l.value->'sections' else '[]' end) s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'ex') = 'array' then s->'ex' else '[]' end) e
    where w.teacher_id = desk
  ),
  r as materialized (
    select x.class_id, x.student_id, x.exercise_id, x.lite, x.comment, m.lesson_id, m.hidden,
      case when jsonb_typeof(x.lite->'at') = 'number' then (x.lite->>'at')::bigint else 0 end as answer_at,
      case when jsonb_typeof(x.comment->'at') = 'number' then (x.comment->>'at')::bigint else 0 end as comment_at
    from pilot_private.prototype_responses x left join ex_map m using (exercise_id)
    where x.teacher_id = desk and x.class_id = any(groups)
  ),
  d as materialized (
    select x.class_id, x.student_id, x.lesson_id, (extract(epoch from x.finished_at) * 1000)::bigint as at
    from pilot_private.prototype_completions x where x.teacher_id = desk and x.class_id = any(groups)
  ),
  cold as materialized (
    select class_id, lesson_id from (
      select class_id, lesson_id, max(greatest(answer_at, comment_at)) as last_ms from r where lesson_id is not null group by 1, 2
      union all select class_id, lesson_id, max(at) from d group by 1, 2) a
    group by 1, 2 having max(last_ms) < cutoff
  ),
  -- text, not jsonb: several times faster for hundreds of thousands of rows
  people as (
    select r.class_id, r.student_id, string_agg(to_json(r.exercise_id)::text || ':' || r.lite::text, ',') as x
    from r left join cold c on c.class_id = r.class_id and c.lesson_id = r.lesson_id
    where c.lesson_id is null or r.lite->'final' = 'true'::jsonb group by 1, 2
  ),
  done_people as (
    select class_id, student_id, string_agg(to_json(lesson_id)::text || ':' || at, ',') as x from d group by 1, 2
  )
  select json_build_object('at', stamp, 'full', true,
    'count', (select count(*) from r), 'doneCount', (select count(*) from d),
    'lite', coalesce((select json_object_agg(z.class_id, z.x) from (select class_id, ('{' || string_agg('"' || student_id || '":{' || x || '}', ',') || '}')::json as x from people group by 1) z), '{}'::json),
    'done', coalesce((select json_object_agg(z.class_id, z.x) from (select class_id, ('{' || string_agg('"' || student_id || '":{' || x || '}', ',') || '}')::json as x from done_people group by 1) z), '{}'::json),
    'comments', coalesce((select json_object_agg(concat_ws('|', r.student_id, r.class_id, r.exercise_id), r.comment)
      from r left join cold c on c.class_id = r.class_id and c.lesson_id = r.lesson_id where r.comment is not null and c.lesson_id is null), '{}'::json),
    'coldLessons', coalesce((select json_agg(concat_ws('|', class_id, lesson_id)) from cold), '[]'::json),
    'lessonSummary', coalesce((select json_object_agg(k, json_build_object('done', done, 'wait', wait)) from (
      select concat_ws('|', r.student_id, r.class_id, r.lesson_id) as k,
        count(*) filter (where not hidden and (lite ? 'ok' or lite->'review' = 'true'::jsonb or lite->'done' = 'true'::jsonb)) as done,
        count(*) filter (where not (comment is not null and comment_at >= answer_at)
          and (lite->'review' = 'true'::jsonb or (lite ? 'ok' and lite->'ok' is distinct from 'true'::jsonb))) as wait
      from r join cold c on c.class_id = r.class_id and c.lesson_id = r.lesson_id group by 1) x), '{}'::json))
  into result;
  return result;
end;
$$;
revoke all on function pilot_private.answers_light(bigint, text[]) from public, anon, authenticated;

create or replace function public.prototype_answers_light(p_since bigint default null)
returns json language sql security definer set search_path to '' as $$ select pilot_private.answers_light(p_since, null) $$;
revoke all on function public.prototype_answers_light(bigint) from public, anon;
grant execute on function public.prototype_answers_light(bigint) to authenticated;

create or replace function public.prototype_answers_part(p_groups text[])
returns json language sql security definer set search_path to '' as $$ select pilot_private.answers_light(null, coalesce(p_groups, '{}')) $$;
revoke all on function public.prototype_answers_part(text[]) from public, anon;
grant execute on function public.prototype_answers_part(text[]) to authenticated;

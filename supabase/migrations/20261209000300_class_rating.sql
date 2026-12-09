-- Class rating for the «Рейтинг» page.
-- A student's state holds only their own answers, so the class table comes from this function:
-- for every student of the class — the name, lessons passed (same rule as the lesson gating: marked
-- passed by the teacher, final test passed, or the lesson finished) and the share of right answers in
-- auto-checked exercises (a final test counts by its best attempt). No answers or emails are returned.
-- Callable by the class teacher and by students of that class.

create or replace function public.prototype_class_rating(p_class text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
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
  from pilot_private.prototype_workspaces w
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

revoke all on function public.prototype_class_rating(text) from public, anon;
grant execute on function public.prototype_class_rating(text) to authenticated;

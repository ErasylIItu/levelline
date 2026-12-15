-- True / false gets a third answer, "not stated" (as in IELTS).
--
-- Written on 2026-12-12, after 20261212000100_item_attempts.sql. Must be applied before the site version with the third answer.
-- The answer comes as p_value = 2 and is stored as "ns"; 0 and 1 stay false and true.
-- With three answers the page cannot guess the right one after a mistake, so the mistake keeps it: gaps[n].right.
-- Everything else is as before.

create or replace function public.prototype_item_try(p_class text, p_lesson text, p_exercise text, p_item integer, p_value integer)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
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

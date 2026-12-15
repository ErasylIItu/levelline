-- Matching words and true / false: each pair or statement is checked at once.
-- Also: two tries instead of three when a choose-a-word gap has only two options,
-- and typed answers no longer depend on commas, colons and quotes.
--
-- Written on 2026-12-12, after 20261210000300_test_solution.sql. Must be applied before the site version r39.
--
-- Stored answer while in progress (same shape as the gaps, 20261209000200_gap_drag_attempts.sql):
--   { partial: true, v: { m: { "<left>": <right> } } or { s: { "<n>": true|false } }, gaps: [{ err, ok, shown }], at }
-- Matching: a right pair stays; a wrong one costs a try; after 3 mistakes the right pair is put in ("shown").
-- True / false: one try; the student's choice is kept, "shown" means it was wrong.

-- Loose form of a typed answer: the usual normalising, then no apostrophes, commas, colons and quotes.
-- If nothing is left (the answer is only such signs), the normalised text is compared as it is.
create or replace function pilot_private.prototype_loose(p_text text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select coalesce(nullif(pilot_private.prototype_normalize(regexp_replace(
    replace(n.base, '''', ''), '[,;:"«»“”„]+', ' ', 'g')), ''), n.base)
  from (select pilot_private.prototype_normalize(p_text) as base) n;
$function$;

create or replace function public.prototype_gap_text_try(p_class text, p_lesson text, p_exercise text, p_gap integer, p_text text)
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
  -- Only matching (field 'm') and true / false (field 's' with a yes / no answer; tests use 's' with sets).
  if field is null or field not in ('m','s')
    or exists (select 1 from jsonb_array_elements(marking->'rules') r where r->>'field' is distinct from field
      or (field = 'm' and r->>'mode' not in ('equal','member'))
      or (field = 's' and (r->>'mode' is distinct from 'equal' or jsonb_typeof(r->'expected') is distinct from 'boolean'))) then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  total := jsonb_array_length(marking->'rules');
  if p_item is null or p_item < 0 or p_item >= total or p_value is null or p_value < 0
    or p_value >= (case when field = 's' then 2 else total end) then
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
    right_item := (rule->'expected') = to_jsonb(p_value = 1);
    vals := vals || jsonb_build_object(p_item::text, p_value = 1);
    gap := gap || case when right_item then '{"ok": true}'::jsonb else '{"err": 1, "shown": true}'::jsonb end;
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

revoke all on function public.prototype_item_try(text, text, text, integer, integer) from public, anon;
grant execute on function public.prototype_item_try(text, text, text, integer, integer) to authenticated;

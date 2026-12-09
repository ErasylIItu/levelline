-- Choose-a-word and type-a-word gaps: each gap is checked at once, 3 attempts per gap,
-- the same way as the drag-word gaps (20261209000200_gap_drag_attempts.sql).
-- Also: typed answers are compared loosely (case, spaces, final dot and apostrophes do not matter:
-- "doesnt like" = "doesn't like" = "Doesn’t like").
--
-- Written on 2026-12-10; applied to level-line-pilot on 2026-12-10.
--
-- Stored answer while in progress:
--   { partial: true, v: { g: { "<gap>": "<text>" } }, gaps: [{ err, ok, shown }], at }
-- Only right (or shown) values are stored; a wrong value is reported back and forgotten.
-- When every gap is done it becomes a normal auto-checked answer: { v, gaps, items, ok, tries: 1, at }.
-- The key rule may carry `show`: the answer as the teacher wrote it, put in after 3 mistakes.

-- Loose form of a typed answer: the usual normalising, then no apostrophes.
create or replace function pilot_private.prototype_loose(p_text text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select replace(pilot_private.prototype_normalize(p_text), '''', '');
$function$;

-- Same as before, except 'text' rules compare loosely on both sides.
create or replace function pilot_private.prototype_mark(marking jsonb, p_value jsonb)
returns jsonb
language sql
immutable
set search_path to ''
as $function$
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

revoke all on function public.prototype_gap_text_try(text, text, text, integer, text) from public, anon;
grant execute on function public.prototype_gap_text_try(text, text, text, integer, text) to authenticated;

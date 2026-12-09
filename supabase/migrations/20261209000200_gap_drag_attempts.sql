-- Drag words into gaps: each word is checked at once, 3 attempts per gap.
--
-- Written on 2026-12-09; applied to level-line-pilot on 2026-12-09, after 20261209000100_final_test_gating.sql.
--
-- A right word stays in its gap. A wrong one goes back to the bank and costs an attempt.
-- After 3 wrong words the right one is put in for the student ("shown") and does not count as correct.
-- The answer key never leaves the database: the student only learns whether one word fits one gap.
--
-- Stored answer while in progress:
--   { partial: true, v: { p: { "<gap>": <bank index> } }, gaps: [{ err, ok, shown }], at }
-- When every gap is done (right or shown) it becomes a normal auto-checked answer:
--   { v, gaps, items: [true/false per gap], ok, tries: 1, at }
-- `partial` answers have no `ok` key, so the teacher's summaries do not count them as done.

create or replace function public.prototype_gap_try(p_class text, p_lesson text, p_exercise text, p_gap integer, p_word integer)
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
  -- Only drag-word exercises: every rule is a 'member' rule on field 'p'.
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
  -- Already finished (or answered the old way): nothing more to check.
  if previous is not null and previous->'partial' is distinct from 'true'::jsonb then return previous; end if;

  placed := case when jsonb_typeof(previous->'v'->'p') = 'object' then previous->'v'->'p' else '{}'::jsonb end;
  gaps := case when jsonb_typeof(previous->'gaps') = 'array' and jsonb_array_length(previous->'gaps') = total
    then previous->'gaps'
    else (select jsonb_agg(jsonb_build_object('err', 0, 'ok', false, 'shown', false)) from generate_series(1, total)) end;
  gap := gaps->p_gap;

  if gap->'ok' = 'true'::jsonb or gap->'shown' = 'true'::jsonb then
    return previous;  -- this gap is already done
  end if;
  -- A bank card placed in another gap cannot be used twice.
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
      -- Put the right word in: the first matching bank card nobody uses yet.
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

revoke all on function public.prototype_gap_try(text, text, text, integer, integer) from public, anon;
grant execute on function public.prototype_gap_try(text, text, text, integer, integer) to authenticated;

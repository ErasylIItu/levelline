-- After a student has sent an ordinary test (not the final test of the lesson), they may see its right answers.
-- Returns, per question, the indices of the right options; nothing before the answer is sent.
create or replace function public.prototype_test_solution(p_class text, p_lesson text, p_exercise text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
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
$$;

revoke all on function public.prototype_test_solution(text,text,text) from public, anon;
grant execute on function public.prototype_test_solution(text,text,text) to authenticated;

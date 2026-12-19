-- The corrected text is no longer kept back until the third check: the student gets it with every check.
-- At the first check there are still hints in place of the right versions (the page keeps the corrected text behind a button then).
create or replace function pilot_private.ai_view(p_result jsonb, p_step integer) returns jsonb
 language sql immutable set search_path to '' as $$
  select case when p_result is null then null else
    p_result || jsonb_build_object('step', p_step, 'mistakes', coalesce((
      select jsonb_agg(case when p_step = 1 then m - 'right' - 'why' else m - 'hint' end order by n)
      from jsonb_array_elements(p_result->'mistakes') with ordinality t(m, n)
      where m->'off' is distinct from 'true'::jsonb), '[]'::jsonb)) end;
$$;

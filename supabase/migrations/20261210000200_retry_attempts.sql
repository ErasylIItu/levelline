-- Three tries for building sentences, matching words, words from letters and putting text in order.
-- Each check marks the parts; right parts count from then on. After the third check (or when all is right)
-- the answer is final: the parts still wrong are filled in with the right answer and listed in "shown".
-- The student never gets the right answer before that.

create or replace function pilot_private.prototype_sequence_fill(rule jsonb)
returns jsonb language plpgsql immutable set search_path to '' as $$
declare
  pool jsonb := rule->'pool';
  want text[];
  used integer[] := '{}';
  result jsonb := '[]'::jsonb;
  piece text;
  idx integer;
  hit integer;
begin
  if jsonb_typeof(pool) is distinct from 'array' then return '[]'::jsonb; end if;
  want := case when coalesce(rule->>'separator', ' ') = ''
    then regexp_split_to_array(rule->'expected'->>0, '')
    else regexp_split_to_array(rule->'expected'->>0, '\s+') end;
  foreach piece in array want loop
    hit := null;
    for idx in 0 .. jsonb_array_length(pool) - 1 loop
      if not idx = any(used) and pilot_private.prototype_normalize(pool->>idx) = piece then hit := idx; exit; end if;
    end loop;
    if hit is null then return '[]'::jsonb; end if;
    used := used || hit;
    result := result || to_jsonb(hit);
  end loop;
  return result;
end;
$$;

create or replace function public.prototype_retry_try(p_class text, p_lesson text, p_exercise text, p_value jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
  assignment record;
  marking jsonb;
  previous jsonb;
  results jsonb;
  before jsonb;
  total integer;
  tries integer;
  max_tries constant integer := 3;
  v jsonb := p_value;
  shown jsonb := '[]'::jsonb;
  rule jsonb;
  field text;
  stored jsonb;
  i integer;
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
    or jsonb_typeof(marking->'rules') is distinct from 'array' or jsonb_array_length(marking->'rules') = 0
    or exists (select 1 from jsonb_array_elements(marking->'rules') r
      where r->>'field' not in ('m','o','b') or (r->>'field' = 'b' and r->>'mode' is distinct from 'sequence'))
    or jsonb_typeof(p_value) is distinct from 'object' or octet_length(p_value::text) > 200000 then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  if not pilot_private.prototype_answer_shape_ok(marking, p_value) then
    raise exception 'Invalid answer format' using errcode='22023';
  end if;

  select r.answer into previous from pilot_private.prototype_responses r
    where r.teacher_id=assignment.teacher_id and r.class_id=p_class and r.exercise_id=p_exercise and r.student_id=actor;
  if previous is not null and previous->'partial' is distinct from 'true'::jsonb then return previous; end if;

  total := jsonb_array_length(marking->'rules');
  results := pilot_private.prototype_mark(marking, p_value);
  before := case when previous->'retry' = 'true'::jsonb and jsonb_typeof(previous->'items') = 'array'
    and jsonb_array_length(previous->'items') = total then previous->'items' end;
  if before is not null then
    select jsonb_agg(r.value = 'true'::jsonb or before->((r.n - 1)::integer) = 'true'::jsonb order by r.n) into results
      from jsonb_array_elements(results) with ordinality r(value, n);
  end if;
  tries := coalesce(case when before is not null then (previous->>'tries')::integer end, 0) + 1;

  if not results @> '[false]'::jsonb or tries >= max_tries then
    for i in 0 .. total - 1 loop
      continue when results->i = 'true'::jsonb;
      shown := shown || to_jsonb(i);
      rule := marking->'rules'->i;
      field := rule->>'field';
      if field = 'o' then
        if jsonb_typeof(v->'o') = 'array' and jsonb_array_length(v->'o') > i then
          v := jsonb_set(v, array['o', i::text], rule->'expected');
        end if;
      else
        if jsonb_typeof(v->field) is distinct from 'object' then v := v || jsonb_build_object(field, '{}'::jsonb); end if;
        v := jsonb_set(v, array[field, i::text],
          case when field = 'm' then rule->'expected' else pilot_private.prototype_sequence_fill(rule) end, true);
      end if;
    end loop;
    stored := jsonb_build_object('v', v, 'items', results, 'tries', tries, 'shown', shown,
      'ok', not results @> '[false]'::jsonb, 'at', pilot_private.prototype_now());
  else
    stored := jsonb_build_object('v', p_value, 'items', results, 'tries', tries, 'partial', true, 'retry', true,
      'at', pilot_private.prototype_now());
  end if;

  insert into pilot_private.prototype_responses (teacher_id,class_id,exercise_id,student_id,answer)
    values (assignment.teacher_id,p_class,p_exercise,actor,stored)
    on conflict (teacher_id,class_id,exercise_id,student_id) do update set answer = excluded.answer;
  return stored;
end;
$$;

revoke all on function public.prototype_retry_try(text,text,text,jsonb) from public, anon;
grant execute on function public.prototype_retry_try(text,text,text,jsonb) to authenticated;
revoke all on function pilot_private.prototype_sequence_fill(jsonb) from public, anon;

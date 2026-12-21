-- The state without the lessons the browser already has.
-- prototype_state sends the full text of every lesson the person can see (a student: every open lesson, up to 1.7 MB).
-- The browser now keeps the lessons it got (IndexedDB, keyed by their md5) and sends p_have = {lesson id: md5}.
-- Lessons whose md5 matches are left out and listed in lessonsKept; the others come with their md5 in lessonHash.
-- An empty or missing p_have gives the full state, as before. prototype_state itself is not changed.
create or replace function public.prototype_state_lean(p_have jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  s jsonb := public.prototype_state();
  have jsonb := case when jsonb_typeof(p_have) = 'object' then p_have else '{}'::jsonb end;
  sent jsonb; kept jsonb; hashes jsonb;
begin
  select coalesce(jsonb_object_agg(x.key, x.value) filter (where not x.same), '{}'::jsonb),
         coalesce(jsonb_agg(x.key) filter (where x.same), '[]'::jsonb),
         coalesce(jsonb_object_agg(x.key, x.h) filter (where not x.same), '{}'::jsonb)
    into sent, kept, hashes
  from (select l.key, l.value, md5(l.value::text) as h, coalesce(have->>l.key = md5(l.value::text), false) as same
        from jsonb_each(case when jsonb_typeof(s->'lessons') = 'object' then s->'lessons' else '{}'::jsonb end) l) x;
  return s || jsonb_build_object('lessons', sent, 'lessonsKept', kept, 'lessonHash', hashes);
end;
$$;

revoke all on function public.prototype_state_lean(jsonb) from public, anon;
grant execute on function public.prototype_state_lean(jsonb) to authenticated;

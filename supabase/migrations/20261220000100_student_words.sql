-- Saving only the changed word (owner's decision 2026-12-20, also for the move to a server in Kazakhstan).
-- Before: all words of a student lay inside one row of prototype_preferences and the page sent that whole row after every answer.
-- Now: one row a word in pilot_private.student_words; the page sends only the words that changed or were deleted
-- (prototype_words_save). prototype_state reads the words from the new table. An older page that still sends the
-- whole list keeps working: prototype_save_personal turns that list into rows. The words of everybody are moved here once.
-- Apply after 20261219000400_ai_sends.sql. prototype_state is a copy of 20261219000100_roles.sql with the 'personal'
-- line changed; prototype_save_personal is a copy of the live function with the words part added.

create table if not exists pilot_private.student_words (
  user_id uuid not null references auth.users(id) on delete cascade,
  word_id text not null check (length(word_id) between 1 and 80),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 300000),
  updated_at timestamptz not null default now(),
  primary key (user_id, word_id));
alter table pilot_private.student_words enable row level security;
revoke all on pilot_private.student_words from public, anon, authenticated, service_role;

-- A whole list of words for one person (the move below, and pages older than this change).
create or replace function pilot_private.words_replace(p_user uuid, p_words jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  delete from pilot_private.student_words where user_id = p_user;
  insert into pilot_private.student_words (user_id, word_id, data)
    select distinct on (w->>'id') p_user, w->>'id', w from jsonb_array_elements(p_words) w
    where jsonb_typeof(w) = 'object' and length(coalesce(w->>'id', '')) between 1 and 80
    order by w->>'id';
end;
$$;
revoke all on function pilot_private.words_replace(uuid, jsonb) from public, anon, authenticated, service_role;

-- The changed words: p_put is a list of word objects (each with its "id"), p_drop the ids of deleted words.
create or replace function public.prototype_words_save(p_put jsonb, p_drop text[]) returns void
language plpgsql security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_put, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_put, '[]'::jsonb)) > 20000
    or coalesce(array_length(p_drop, 1), 0) > 20000
    or exists (select 1 from jsonb_array_elements(coalesce(p_put, '[]'::jsonb)) w
      where jsonb_typeof(w) <> 'object' or length(coalesce(w->>'id', '')) not between 1 and 80 or octet_length(w::text) > 300000) then
    raise exception 'Invalid words' using errcode = '22023';
  end if;
  if coalesce(array_length(p_drop, 1), 0) > 0 then
    delete from pilot_private.student_words where user_id = actor and word_id = any (p_drop);
  end if;
  insert into pilot_private.student_words as s (user_id, word_id, data, updated_at)
    select distinct on (w->>'id') actor, w->>'id', w, now() from jsonb_array_elements(coalesce(p_put, '[]'::jsonb)) w order by w->>'id'
    on conflict (user_id, word_id) do update set data = excluded.data, updated_at = excluded.updated_at;
  if (select count(*) from pilot_private.student_words where user_id = actor) > 20000 then
    raise exception 'Too many words' using errcode = '22023';
  end if;
  -- The other devices of this person learn that something changed.
  perform pilot_private.bump_sync(array[actor]);
end;
$$;
revoke all on function public.prototype_words_save(jsonb, text[]) from public, anon;
grant execute on function public.prototype_words_save(jsonb, text[]) to authenticated;

CREATE OR REPLACE FUNCTION public.prototype_save_personal(p_content jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.pilot_setup_profile();
  if jsonb_typeof(p_content) is distinct from 'object' or octet_length(p_content::text)>2500000 then
    raise exception 'Invalid preferences' using errcode = '22023';
  end if;
  -- An older page still sends all its words here: they replace the student's words as a whole, as before.
  if jsonb_typeof(p_content->'words') = 'array' then
    perform pilot_private.words_replace(auth.uid(), p_content->'words');
  end if;
  insert into pilot_private.prototype_preferences (user_id,content) values (auth.uid(),p_content - 'words')
    on conflict (user_id) do update set content = excluded.content;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  teacher boolean;   -- an admin
  staff boolean;     -- an admin or a curator
  desk uuid;         -- the workspace of an admin or a curator
  account record;
  result jsonb;
  cutoff bigint := (extract(epoch from now() - interval '30 days') * 1000)::bigint;
begin
  select * into account from public.pilot_setup_profile();
  teacher := account.is_teacher;
  staff := teacher or exists (select 1 from pilot_private.curators x where x.user_id = actor);
  desk := coalesce(pilot_private.desk_of(actor),
    (select g.teacher_id from pilot_private.group_curators g where g.user_id = actor order by g.added_at limit 1));
  with visible_classes as (
    select w.teacher_id, c->>'id' as class_id, c, w.content
    from pilot_private.workspace_core w
    cross join lateral jsonb_array_elements(w.content->'classes') c
    where case when teacher then w.teacher_id = desk
      when staff then w.teacher_id = desk and exists (select 1 from pilot_private.group_curators g
        where g.teacher_id = w.teacher_id and g.class_id = c->>'id' and g.user_id = actor)
      else exists (select 1 from pilot_private.prototype_roster r
        where r.teacher_id = w.teacher_id and r.class_id = c->>'id' and r.student_id = actor) end
  ),
  student_lessons as (
    select v.teacher_id, v.class_id, v.content, wl.public, x.a, x.n,
      pilot_private.prototype_lesson_state(v.teacher_id, v.content, v.class_id, x.a->>'id', actor) as state
    from visible_classes v
    cross join lateral jsonb_array_elements(v.c->'lessons') with ordinality as x(a, n)
    join pilot_private.workspace_lessons wl on wl.teacher_id = v.teacher_id and wl.lesson_id = x.a->>'id' and wl.public is not null
    where not staff
  ),
  -- A curator sees only the lessons of the courses their groups belong to.
  curator_lessons as (
    select distinct x->>'id' as id from visible_classes v cross join lateral jsonb_array_elements(v.c->'lessons') x where staff and not teacher
  ),
  people as (
    select actor as id
    union select distinct teacher_id from visible_classes
    union select r.student_id from pilot_private.prototype_roster r join visible_classes v using (teacher_id, class_id) where staff
    union select unnest(pilot_private.staff_of(v.teacher_id, v.class_id)) from visible_classes v
  ),
  ex_map as (
    select w.teacher_id, l.key as lesson_id, e->>'id' as exercise_id, (e->'hidden') = 'true'::jsonb as hidden
    from pilot_private.prototype_workspaces w
    cross join lateral jsonb_each(case when jsonb_typeof(w.content->'lessons') = 'object' then w.content->'lessons' else '{}' end) l
    cross join lateral jsonb_array_elements(case when jsonb_typeof(l.value->'sections') = 'array' then l.value->'sections' else '[]' end) s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'ex') = 'array' then s->'ex' else '[]' end) e
    where staff and w.teacher_id = desk
  ),
  teacher_responses as (
    select s.*, m.lesson_id, m.hidden,
      case when jsonb_typeof(s.answer->'at') = 'number' then (s.answer->>'at')::bigint else 0 end as answer_at,
      case when jsonb_typeof(s.comment->'at') = 'number' then (s.comment->>'at')::bigint else 0 end as comment_at
    from pilot_private.prototype_responses s join ex_map m using (teacher_id, exercise_id)
    where s.teacher_id = desk and exists (select 1 from visible_classes v where v.class_id = s.class_id)
  ),
  activity as (
    select class_id, lesson_id, max(greatest(answer_at, comment_at)) as last_ms from teacher_responses group by 1, 2
    union all
    select class_id, lesson_id, max((extract(epoch from finished_at) * 1000)::bigint)
    from pilot_private.prototype_completions where staff and teacher_id = desk
      and class_id in (select v.class_id from visible_classes v) group by 1, 2
  ),
  cold as (
    select class_id, lesson_id from activity group by 1, 2 having max(last_ms) < cutoff
  ),
  cold_responses as (
    select r.* from teacher_responses r join cold c using (class_id, lesson_id)
  )
  select jsonb_build_object(
    'teacher', teacher,
    'curator', staff and not teacher,
    'desk', desk,
    'pending', (select q.state from pilot_private.admin_requests q where q.user_id = actor and not teacher),
    'requests', case when teacher then coalesce((select jsonb_agg(jsonb_build_object('id', q.user_id, 'email', u.email,
        'name', coalesce(p.display_name, ''), 'at', (extract(epoch from q.created_at) * 1000)::bigint) order by q.created_at)
      from pilot_private.admin_requests q join auth.users u on u.id = q.user_id left join public.pilot_profiles p on p.user_id = q.user_id
      where q.state = 'wait'), '[]'::jsonb) else '[]'::jsonb end,
    'curators', case when teacher then coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.name), x.email) from (
        select c.user_id as id, u.email::text as email, coalesce(p.display_name, '') as name
          from pilot_private.curators c join auth.users u on u.id = c.user_id left join public.pilot_profiles p on p.user_id = c.user_id
        union all select null, i.email, '' from pilot_private.curator_invites i) x), '[]'::jsonb) else '[]'::jsonb end,
    'admins', case when teacher then (select jsonb_agg(jsonb_build_object('id', t.user_id, 'email', u.email,
        'name', coalesce(p.display_name, ''), 'first', t.user_id = desk) order by t.user_id <> desk, u.email)
      from pilot_private.teachers t join auth.users u on u.id = t.user_id left join public.pilot_profiles p on p.user_id = t.user_id
      where coalesce(t.desk_id, t.user_id) = desk) else '[]'::jsonb end,
    'notices', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'text', n.body, 'link', n.link,
        'at', (extract(epoch from n.created_at) * 1000)::bigint) order by n.created_at desc)
      from (select * from pilot_private.notices x where x.user_id = actor order by x.created_at desc limit 40) n), '[]'::jsonb),
    'course', case when teacher then coalesce((select content->'course' from pilot_private.prototype_workspaces where teacher_id = desk), '[]'::jsonb) else '[]'::jsonb end,
    'revision', coalesce((select revision from pilot_private.prototype_workspaces where teacher_id = desk and teacher), 0),
    'materials', case when teacher then coalesce((select content->'materials' from pilot_private.prototype_workspaces where teacher_id = desk), '[]'::jsonb)
      when staff then coalesce((select jsonb_agg(m.value || jsonb_build_object('lessons', k.list) order by m.n)
        from pilot_private.prototype_workspaces w cross join lateral jsonb_array_elements(w.content->'materials') with ordinality m(value, n)
        cross join lateral (select jsonb_agg(i.id order by i.n) as list from jsonb_array_elements_text(m.value->'lessons') with ordinality i(id, n) where i.id in (select c.id from curator_lessons c)) k
        where w.teacher_id = desk and k.list is not null), '[]'::jsonb)
      else '[]'::jsonb end,
    'events', coalesce((select content->'events' from pilot_private.prototype_workspaces where teacher_id = desk and teacher), '[]'::jsonb),
    'lessons', case when teacher then coalesce((select content->'lessons' from pilot_private.prototype_workspaces where teacher_id = desk), '{}'::jsonb)
      when staff then coalesce((select jsonb_object_agg(l.key, l.value) from pilot_private.prototype_workspaces w cross join lateral jsonb_each(w.content->'lessons') l
        where w.teacher_id = desk and l.key in (select c.id from curator_lessons c)), '{}'::jsonb)
      else coalesce((select jsonb_object_agg(l.a->>'id', l.public)
        from student_lessons l where l.state = 'open'), '{}'::jsonb) end,
    'classes', coalesce((select jsonb_agg(v.c || jsonb_build_object(
      'curator', (select jsonb_build_object('id', g.user_id, 'name', coalesce(p.display_name, ''), 'email', case when staff then g.email else '' end)
        from pilot_private.group_curators g left join public.pilot_profiles p on p.user_id = g.user_id
        where g.teacher_id = v.teacher_id and g.class_id = v.class_id),
      'students', case when staff then coalesce((select jsonb_agg(r.student_id)
        from pilot_private.prototype_roster r where r.teacher_id = v.teacher_id and r.class_id = v.class_id), '[]'::jsonb)
        else jsonb_build_array(actor) end,
      'lessons', case when staff then v.c->'lessons' else coalesce((select jsonb_agg(jsonb_build_object(
          'id', l.a->'id',
          'open', l.state = 'open',
          'locked', l.state = 'locked',
          'mode', coalesce(l.a->'mode', to_jsonb(case when l.a->'open' = 'true'::jsonb then 'open' else 'closed' end)),
          'passed', l.a->'passed',
          'title', l.public->'title',
          'extra', coalesce(l.a->'extra'->(actor::text), '0'::jsonb),
          'final', pilot_private.prototype_final(l.teacher_id, l.content, l.class_id, l.a->>'id', actor)
        ) order by l.n)
        from student_lessons l where l.teacher_id = v.teacher_id and l.class_id = v.class_id), '[]'::jsonb) end))
      from visible_classes v), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', u.id,
      'name', coalesce(p.display_name, left(nullif(btrim(u.raw_user_meta_data->>'display_name'), ''), 80), 'Ученик'),
      'role', case when exists (select 1 from pilot_private.teachers t where t.user_id = u.id) then 'teacher'
        when exists (select 1 from pilot_private.curators t where t.user_id = u.id) then 'curator' else 'student' end,
      'email', case when u.id = actor or teacher then u.email else '' end))
      from people i join auth.users u on u.id = i.id left join public.pilot_profiles p on p.user_id = u.id), '[]'::jsonb),
    'answers', coalesce((select jsonb_object_agg(concat_ws('|', s.student_id,s.class_id,s.exercise_id), s.answer)
      from pilot_private.prototype_responses s join visible_classes v using(teacher_id,class_id)
      where (staff or s.student_id = actor)
        -- A final test is always sent: it decides where the student is now.
        and (s.answer->'final' = 'true'::jsonb or not exists (select 1 from cold_responses c where c.teacher_id = s.teacher_id and c.class_id = s.class_id
          and c.student_id = s.student_id and c.exercise_id = s.exercise_id))), '{}'::jsonb),
    'comments', coalesce((select jsonb_object_agg(concat_ws('|', s.student_id,s.class_id,s.exercise_id), s.comment)
      from pilot_private.prototype_responses s join visible_classes v using(teacher_id,class_id)
      where s.comment is not null and (staff or s.student_id = actor)
        and not exists (select 1 from cold_responses c where c.teacher_id = s.teacher_id and c.class_id = s.class_id
          and c.student_id = s.student_id and c.exercise_id = s.exercise_id)), '{}'::jsonb),
    'lessonCompletions', coalesce((select jsonb_object_agg(concat_ws('|', s.student_id,s.class_id,s.lesson_id),
      jsonb_build_object('at',(extract(epoch from s.finished_at)*1000)::bigint))
      from pilot_private.prototype_completions s join visible_classes v using(teacher_id,class_id)
      where staff or s.student_id = actor), '{}'::jsonb),
    'coldLessons', coalesce((select jsonb_agg(concat_ws('|', class_id, lesson_id)) from cold), '[]'::jsonb),
    'lessonSummary', coalesce((select jsonb_object_agg(k, jsonb_build_object('done', done, 'wait', wait)) from (
      select concat_ws('|', student_id, class_id, lesson_id) as k,
        count(*) filter (where not hidden and (answer ? 'ok' or answer->'review' = 'true'::jsonb or answer->'done' = 'true'::jsonb)) as done,
        count(*) filter (where not (comment is not null and comment_at >= answer_at)
          and (answer->'review' = 'true'::jsonb or (answer ? 'ok' and answer->'ok' is distinct from 'true'::jsonb))) as wait
      from cold_responses group by 1) x), '{}'::jsonb),
    -- Words come from their own table (one row a word); the rest of the personal data stays in prototype_preferences.
    'personal', coalesce((select content - 'words' from pilot_private.prototype_preferences where user_id = actor), '{}'::jsonb)
      || jsonb_build_object('words', coalesce((select jsonb_agg(w.data order by (w.data->>'added')::numeric desc nulls last, w.word_id)
        from pilot_private.student_words w where w.user_id = actor), '[]'::jsonb))
  ) into result;
  return result || jsonb_build_object('actor', actor);
end;
$function$;

-- The words of one student for the people around (2026-12-20): an admin of the student's group or its curator.
-- Pictures are left out: the statistics need only the words.
create or replace function public.prototype_student_words(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null or not exists (select 1 from pilot_private.prototype_roster r
      where r.student_id = p_student and pilot_private.staff_desk(r.class_id) is not null) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(w.data - 'pic') from pilot_private.student_words w where w.user_id = p_student), '[]'::jsonb);
end;
$$;
revoke all on function public.prototype_student_words(uuid) from public, anon;
grant execute on function public.prototype_student_words(uuid) to authenticated;

-- The move: the words of everybody leave prototype_preferences for the new table.
do $$
declare r record;
begin
  for r in select user_id, content->'words' as words from pilot_private.prototype_preferences where jsonb_typeof(content->'words') = 'array' loop
    perform pilot_private.words_replace(r.user_id, r.words);
  end loop;
  update pilot_private.prototype_preferences set content = content - 'words' where content ? 'words';
end $$;

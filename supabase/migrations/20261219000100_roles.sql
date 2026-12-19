-- Stage 1 (2026-12-19): roles admin / curator / student, groups with a curator, requests of new admins, letters, notices, leaving the site.
-- Tried on the test copy (tools/test-db). NOT applied to the live database yet.
--
-- The names in the code stay: 'teacher' is an admin, a "class" is a group of a course.
--   * All admins work in one workspace (the "desk") of the first admin: teachers.desk_id; null means their own.
--   * A group has one curator: group_curators. A person who chose "Curator" at sign-up has no rights until an admin adds their email.
--   * "Admin" at sign-up is only a request; an admin accepts it. On an empty server the first one is accepted by hand:
--       insert into pilot_private.teachers (user_id) select id from auth.users where email = '...';
--   * A curator reads lessons, answers and results of their own groups, comments and marks. Every saving of lessons still asks require_teacher().

alter table pilot_private.teachers add column if not exists desk_id uuid references auth.users(id) on delete set null;

create table if not exists pilot_private.curators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now());
-- Curators added by an admin who have not signed up yet.
create table if not exists pilot_private.curator_invites (
  email text primary key,
  added_at timestamptz not null default now());
create table if not exists pilot_private.group_curators (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  class_id text not null,
  email text not null,
  user_id uuid references auth.users(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (teacher_id, class_id));
create index if not exists group_curators_user_idx on pilot_private.group_curators (user_id);
create index if not exists group_curators_email_idx on pilot_private.group_curators (email);
create table if not exists pilot_private.admin_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state text not null default 'wait' check (state in ('wait', 'no')),
  created_at timestamptz not null default now());
-- Letters wait here until the Edge Function "letters" sends them.
create table if not exists pilot_private.letters (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  kind text not null check (kind in ('admin-request', 'admin-yes', 'curator')),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  taken_at timestamptz, sent_at timestamptz, tries integer not null default 0);
-- Bell messages from other people (the site could only write them to its own user before).
create table if not exists pilot_private.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete cascade,
  body text not null, link text not null default '',
  created_at timestamptz not null default now());
create index if not exists notices_user_idx on pilot_private.notices (user_id, created_at desc);
create index if not exists notices_sender_idx on pilot_private.notices (sender_id, created_at desc);
alter table pilot_private.curators enable row level security;
alter table pilot_private.curator_invites enable row level security;
alter table pilot_private.group_curators enable row level security;
alter table pilot_private.admin_requests enable row level security;
alter table pilot_private.letters enable row level security;
alter table pilot_private.notices enable row level security;
revoke all on pilot_private.curators, pilot_private.curator_invites, pilot_private.group_curators, pilot_private.admin_requests, pilot_private.letters, pilot_private.notices from public, anon, authenticated, service_role;

-- 1. Who is who ------------------------------------------------------------------------------------

-- The workspace an admin works in; null when the person is not an admin.
create or replace function pilot_private.desk_of(person uuid) returns uuid
language sql stable security definer set search_path to '' as $$
  select coalesce(t.desk_id, t.user_id) from pilot_private.teachers t where t.user_id = person;
$$;

-- The workspace of a group, if the person may read the group as an admin or as its curator; otherwise null.
create or replace function pilot_private.staff_desk(p_class text) returns uuid
language sql stable security definer set search_path to '' as $$
  select coalesce(
    (select w.teacher_id from pilot_private.workspace_core w
      where w.teacher_id = pilot_private.desk_of((select auth.uid()))
        and exists (select 1 from jsonb_array_elements(w.content->'classes') c where c->>'id' = p_class)),
    (select g.teacher_id from pilot_private.group_curators g where g.class_id = p_class and g.user_id = (select auth.uid()) limit 1));
$$;

-- Admins of a workspace and the curator of the group (or of all groups when no group is named).
create or replace function pilot_private.staff_of(p_teacher uuid, p_class text) returns uuid[]
language sql stable security definer set search_path to '' as $$
  select array(select t.user_id from pilot_private.teachers t where coalesce(t.desk_id, t.user_id) = p_teacher
    union select g.user_id from pilot_private.group_curators g
      where g.teacher_id = p_teacher and g.user_id is not null and (p_class is null or g.class_id = p_class));
$$;

CREATE OR REPLACE FUNCTION pilot_private.require_teacher()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare teacher uuid := pilot_private.desk_of(auth.uid());
begin
  if teacher is null then
    raise exception 'Teacher access required' using errcode = '42501';
  end if;
  return teacher;
end;
$function$;

CREATE OR REPLACE FUNCTION pilot_policy.teaches_student(student text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from pilot_private.prototype_roster r
    where r.student_id::text = student
      and (r.teacher_id = (select pilot_private.desk_of((select auth.uid())))
        or exists (select 1 from pilot_private.group_curators g
          where g.teacher_id = r.teacher_id and g.class_id = r.class_id and g.user_id = (select auth.uid()))));
$function$;

-- 2. The first sign-in -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.pilot_setup_profile()
 RETURNS TABLE(user_id uuid, display_name text, is_teacher boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare account auth.users;
begin
  select u.* into account from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null and u.email is not null;
  if not found then
    raise exception 'Confirm your email first' using errcode = '42501';
  end if;
  insert into public.pilot_profiles as p (user_id, display_name)
    values (account.id, left(coalesce(nullif(btrim(account.raw_user_meta_data->>'display_name'), ''),
      nullif(split_part(account.email, '@', 1), ''), 'Ученик'), 80))
    on conflict on constraint pilot_profiles_pkey do nothing;
  if found then
    if exists (select 1 from pilot_private.group_curators g where g.email = lower(account.email) and g.user_id is null)
      or exists (select 1 from pilot_private.curator_invites i where i.email = lower(account.email)) then
      -- An admin has already invited this email: the person is the curator of those groups.
      insert into pilot_private.curators (user_id) values (account.id) on conflict do nothing;
      update pilot_private.group_curators g set user_id = account.id where g.email = lower(account.email) and g.user_id is null;
      delete from pilot_private.curator_invites i where i.email = lower(account.email);
      perform pilot_private.bump_sync(array(select t.user_id from pilot_private.teachers t));
    elsif account.raw_user_meta_data->>'requested_role' = 'curator' then
      insert into pilot_private.curators (user_id) values (account.id) on conflict do nothing;
      perform pilot_private.bump_sync(array(select t.user_id from pilot_private.teachers t));
    elsif account.raw_user_meta_data->>'requested_role' = 'teacher'
      and not exists (select 1 from pilot_private.teachers t where t.user_id = account.id) then
      -- Nobody becomes an admin alone: this is a request.
      insert into pilot_private.admin_requests (user_id) values (account.id) on conflict do nothing;
      insert into pilot_private.letters (email, kind, data) values ('levelline26@gmail.com', 'admin-request',
        jsonb_build_object('name', left(coalesce(account.raw_user_meta_data->>'display_name', ''), 80), 'email', account.email));
      perform pilot_private.bump_sync(array(select t.user_id from pilot_private.teachers t));
    end if;
  end if;
  return query select p.user_id, p.display_name,
    exists(select 1 from pilot_private.teachers t where t.user_id = p.user_id)
    from public.pilot_profiles p where p.user_id = account.id;
end;
$function$;

-- 3. Changes reach everybody who can see them -------------------------------------------------------

CREATE OR REPLACE FUNCTION pilot_private.sync_peers(person uuid)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select array(
    select person
    union select r.student_id from pilot_private.prototype_roster r where r.teacher_id = person
    union select unnest(pilot_private.staff_of(person, null))
    union select r.student_id from pilot_private.group_curators g
      join pilot_private.prototype_roster r on r.teacher_id = g.teacher_id and r.class_id = g.class_id where g.user_id = person
    union select unnest(pilot_private.staff_of(r.teacher_id, r.class_id)) from pilot_private.prototype_roster r where r.student_id = person);
$function$;

CREATE OR REPLACE FUNCTION pilot_private.sync_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  teacher uuid;
  student uuid;
begin
  -- In a trigger the missing side (OLD on insert, NEW on delete) is null.
  if tg_table_name in ('prototype_responses', 'prototype_completions') then
    teacher := coalesce(new.teacher_id, old.teacher_id);
    student := coalesce(new.student_id, old.student_id);
    if (select auth.uid()) is distinct from student then
      perform pilot_private.bump_sync(pilot_private.staff_of(teacher, coalesce(new.class_id, old.class_id)) || student);   -- a comment
    else
      perform pilot_private.bump_sync(array[student]);
      insert into pilot_private.class_marks as c (teacher_id, student_id, mark)
        values (teacher, student, nextval('pilot_private.sync_mark_seq'))
        on conflict (teacher_id, student_id) do update set mark = excluded.mark;
    end if;
  elsif tg_table_name = 'prototype_workspaces' then
    -- Lessons and classes of a teacher are visible to every student on the roster.
    perform pilot_private.bump_sync(pilot_private.sync_peers(coalesce(new.teacher_id, old.teacher_id)));
  elsif tg_table_name = 'prototype_roster' then
    perform pilot_private.bump_sync(pilot_private.staff_of(coalesce(new.teacher_id, old.teacher_id), null)
      || array[new.student_id, old.student_id]);
  elsif tg_table_name in ('prototype_preferences', 'teachers') then
    perform pilot_private.bump_sync(array[new.user_id, old.user_id]);
  elsif tg_table_name = 'pilot_profiles' then
    -- A name is visible to the people around.
    perform pilot_private.bump_sync(pilot_private.sync_peers(coalesce(new.user_id, old.user_id)));
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_version()
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((
    select case when s.own_session is not null
                 and s.own_session = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
                then s.prev_mark else s.mark end
    from pilot_private.sync_marks s where s.user_id = (select auth.uid())), 0)
  + coalesce((select sum(c.mark) from pilot_private.class_marks c where c.teacher_id = (select pilot_private.desk_of((select auth.uid())))), 0)::bigint
  + coalesce((select sum(c.mark) from pilot_private.class_marks c where exists (select 1 from pilot_private.group_curators g
      join pilot_private.prototype_roster r on r.teacher_id = g.teacher_id and r.class_id = g.class_id
      where g.user_id = (select auth.uid()) and c.teacher_id = g.teacher_id and c.student_id = r.student_id)), 0)::bigint;
$function$;

CREATE OR REPLACE FUNCTION pilot_private.ai_forget()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if jsonb_typeof(new.content->'classes') is distinct from 'array' then return null; end if;
  delete from pilot_private.ai_checks k where k.teacher_id = new.teacher_id
    and not exists (select 1 from jsonb_array_elements(new.content->'classes') x where x->>'id' = k.class_id);
  delete from pilot_private.group_curators g where g.teacher_id = new.teacher_id
    and not exists (select 1 from jsonb_array_elements(new.content->'classes') x where x->>'id' = g.class_id);
  return null;
end;
$function$;

-- 4. What a person sees ----------------------------------------------------------------------------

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
    'personal', coalesce((select content from pilot_private.prototype_preferences where user_id = actor), '{}'::jsonb)
  ) into result;
  return result || jsonb_build_object('actor', actor);
end;
$function$;

CREATE OR REPLACE FUNCTION public.prototype_lesson_answers(p_class text, p_lesson text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with ex as (
    select e->>'id' as exercise_id
    from pilot_private.prototype_workspaces w
    cross join lateral jsonb_array_elements(case when jsonb_typeof(w.content->'lessons'->p_lesson->'sections') = 'array'
      then w.content->'lessons'->p_lesson->'sections' else '[]' end) s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'ex') = 'array' then s->'ex' else '[]' end) e
    where w.teacher_id = (select pilot_private.staff_desk(p_class))
  ),
  rows as (
    select r.* from pilot_private.prototype_responses r join ex using (exercise_id)
    where r.teacher_id = (select pilot_private.staff_desk(p_class)) and r.class_id = p_class
  )
  select jsonb_build_object(
    'answers', coalesce((select jsonb_object_agg(concat_ws('|', student_id, class_id, exercise_id), answer) from rows), '{}'::jsonb),
    'comments', coalesce((select jsonb_object_agg(concat_ws('|', student_id, class_id, exercise_id), comment) from rows where comment is not null), '{}'::jsonb));
$function$;

CREATE OR REPLACE FUNCTION public.prototype_class_rating(p_class text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  from pilot_private.workspace_core w
  where exists (select 1 from jsonb_array_elements(w.content->'classes') c where c->>'id' = p_class)
    and (w.teacher_id = pilot_private.staff_desk(p_class) or exists (select 1 from pilot_private.prototype_roster r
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

CREATE OR REPLACE FUNCTION public.prototype_ai_allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from pilot_private.ai_teachers where teacher_id = (select pilot_private.desk_of((select auth.uid()))))
    and (select enabled from pilot_private.ai_settings);
$function$;

CREATE OR REPLACE FUNCTION public.prototype_ai_checks(p_class text, p_lesson text, p_student uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'checks', coalesce((select jsonb_agg(case when p_student is null then pilot_private.ai_state(k)
        else jsonb_build_object('id', k.id, 'state', 'done', 'ex', k.exercise_id, 'answer', k.answer,
          'at', (extract(epoch from k.finished_at) * 1000)::bigint, 'result', k.result || jsonb_build_object('step', 4)) end
        order by k.finished_at) from pilot_private.ai_checks k
      where k.class_id = p_class and k.lesson_id = p_lesson and k.state = 'done'
        and case when p_student is null then k.student_id = (select auth.uid())
          else k.student_id = p_student and k.teacher_id = (select pilot_private.staff_desk(p_class)) end), '[]'::jsonb),
    'allowed', case when p_student is null then exists (select 1 from pilot_private.prototype_roster r
        join pilot_private.ai_teachers t on t.teacher_id = r.teacher_id
        where r.class_id = p_class and r.student_id = (select auth.uid())) and (select enabled from pilot_private.ai_settings) end,
    -- A check that was going when the page was reloaded.
    'going', (select jsonb_build_object('id', k.id, 'ex', k.exercise_id) from pilot_private.ai_checks k
      where p_student is null and k.student_id = (select auth.uid()) and k.class_id = p_class and k.lesson_id = p_lesson
        and (k.state = 'queue' and k.seen_at > now() - interval '30 seconds' or k.state = 'work' and k.started_at > now() - interval '90 seconds')
      order by k.created_at desc limit 1));
$function$;

CREATE OR REPLACE FUNCTION public.prototype_ai_mark(p_id uuid, p_index integer, p_off boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update pilot_private.ai_checks set result = jsonb_set(result, array['mistakes', p_index::text, 'off'], to_jsonb(p_off), true)
    where id = p_id and teacher_id = pilot_private.staff_desk(class_id) and state = 'done' and p_index >= 0 and jsonb_typeof(result->'mistakes'->p_index) = 'object';
  if not found then raise exception 'Assignment access denied' using errcode = '42501'; end if;
end;
$function$;

-- 5. Comments and marks: an admin or the curator of the group --------------------------------------

drop function if exists public.prototype_comment(text, text, uuid, text);

CREATE OR REPLACE FUNCTION public.prototype_comment(p_class text, p_exercise text, p_student uuid, p_text text, p_mark integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  teacher uuid := pilot_private.staff_desk(p_class);
  body text := coalesce(btrim(p_text), '');
  entry jsonb;
begin
  if teacher is null then raise exception 'Teacher access required' using errcode = '42501'; end if;
  if length(body) > 4000 or p_mark not between 1 and 5 then
    raise exception 'Invalid comment' using errcode='22023';
  end if;
  update pilot_private.prototype_responses
    set comment = case when body = '' and p_mark is null then null
      else jsonb_build_object('text',body,'at',pilot_private.prototype_now(),'by',auth.uid())
        || case when p_mark is null then '{}'::jsonb else jsonb_build_object('mark', p_mark) end end
    where teacher_id=teacher and class_id=p_class and exercise_id=p_exercise and student_id=p_student
    returning comment into entry;
  if not found then raise exception 'Response not found' using errcode='42501'; end if;
  return entry;
end;
$function$;

-- 6. Saving the workspace: the list "course" holds the courses ---------------------------------

CREATE OR REPLACE FUNCTION public.prototype_save_part(p_revision integer, p_patch jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  teacher uuid := pilot_private.require_teacher();
  full_send boolean := coalesce(p_patch->'full' = 'true'::jsonb, false);
  gone text[];
  stored jsonb;
  stored_revision integer;
  part text;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or octet_length(p_patch::text) > 12500000
    or jsonb_typeof(coalesce(p_patch->'removed', '[]'::jsonb)) <> 'array' then
    raise exception 'Invalid workspace' using errcode = '22023';
  end if;
  foreach part in array array['lessons', 'keys', 'publicLessons'] loop
    if p_patch ? part and jsonb_typeof(p_patch->part) <> 'object' then
      raise exception 'Invalid workspace' using errcode = '22023';
    end if;
  end loop;
  foreach part in array array['classes', 'materials', 'events', 'course'] loop
    if p_patch ? part and jsonb_typeof(p_patch->part) <> 'array' then
      raise exception 'Invalid workspace' using errcode = '22023';
    end if;
  end loop;
  -- A lesson always comes together with its answer keys and its public version.
  if exists (select 1 from jsonb_object_keys(coalesce(p_patch->'lessons', '{}'::jsonb)) id
      where not coalesce(p_patch->'keys' ? id, false) or not coalesce(p_patch->'publicLessons' ? id, false)) then
    raise exception 'Invalid workspace' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_patch->'classes', '[]'::jsonb)) c
    where (c->>'id') is null or (c->>'id') !~ '^[A-Za-z0-9_-]{1,80}$'
      or c->>'teacherId' is distinct from teacher::text
      or jsonb_typeof(c->'lessons') is distinct from 'array') then
    raise exception 'Invalid classroom' using errcode = '22023';
  end if;
  insert into pilot_private.prototype_workspaces (teacher_id) values (teacher) on conflict do nothing;
  select w.content, w.revision into stored, stored_revision
    from pilot_private.prototype_workspaces w where w.teacher_id = teacher for update;
  if stored_revision is distinct from p_revision then
    raise exception 'Workspace changed in another session' using errcode = '40001';
  end if;
  if not full_send and stored->'format' is distinct from p_patch->'format' then
    raise exception 'All lessons are needed' using errcode = 'LL001';
  end if;
  select coalesce(array_agg(x), '{}') into gone from jsonb_array_elements_text(coalesce(p_patch->'removed', '[]'::jsonb)) x;
  foreach part in array array['lessons', 'keys', 'publicLessons'] loop
    stored := stored || jsonb_build_object(part,
      (case when jsonb_typeof(stored->part) = 'object' then stored->part else '{}'::jsonb end - gone)
      || coalesce(p_patch->part, '{}'::jsonb));
  end loop;
  foreach part in array array['classes', 'materials', 'events', 'course'] loop
    stored := stored || jsonb_build_object(part, coalesce(p_patch->part,
      case when jsonb_typeof(stored->part) = 'array' then stored->part else '[]'::jsonb end));
  end loop;
  if p_patch ? 'format' then stored := stored || jsonb_build_object('format', p_patch->'format'); end if;
  if octet_length(stored::text) > 40000000 then
    raise exception 'Workspace is too large' using errcode = '54000';
  end if;
  update pilot_private.prototype_workspaces set content = stored, revision = revision + 1
    where teacher_id = teacher returning revision into stored_revision;
  return stored_revision;
end;
$function$;

-- 7. Students, curators, admins --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prototype_enroll(p_class text, p_email text, p_student uuid, p_remove boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  teacher uuid := pilot_private.require_teacher();
  student uuid;
begin
  perform 1 from pilot_private.prototype_workspaces w
    where w.teacher_id = teacher and exists (
      select 1 from jsonb_array_elements(w.content->'classes') c where c->>'id' = p_class
    ) for update;
  if not found then raise exception 'Class access denied' using errcode = '42501'; end if;
  if p_remove then
    delete from pilot_private.prototype_roster r where r.teacher_id = teacher
      and r.class_id = p_class and r.student_id = p_student;
  else
    select u.id into student from auth.users u
      where u.email_confirmed_at is not null and u.is_sso_user is false
        and ((p_email is not null and u.email = lower(btrim(p_email))) or
          (p_student = u.id and exists (select 1 from pilot_private.prototype_roster r
            where r.teacher_id = teacher and r.student_id = u.id)))
        and not exists (select 1 from pilot_private.teachers t where t.user_id = u.id)
        and not exists (select 1 from pilot_private.group_curators t where t.user_id = u.id)
        and not exists (select 1 from pilot_private.admin_requests t where t.user_id = u.id and t.state = 'wait');
    if not found then raise exception 'Student must register first' using errcode = 'P0002'; end if;
    insert into pilot_private.prototype_roster values (teacher, p_class, student) on conflict do nothing;
    if found then
      delete from pilot_private.curators where user_id = student;   -- chose "Curator" by mistake and has no group
      insert into pilot_private.notices (user_id, sender_id, body, link)
        select student, auth.uid(), 'Вас добавили в группу «' || left(c->>'title', 120) || '»', '#/s/home'
        from pilot_private.workspace_core w cross join lateral jsonb_array_elements(w.content->'classes') c
        where w.teacher_id = teacher and c->>'id' = p_class;
      return true;
    end if;
    return false;
  end if;
  return found;
end;
$function$;
-- A student goes to another group with all answers and results.
create or replace function public.prototype_move_student(p_from text, p_to text, p_student uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare teacher uuid := pilot_private.require_teacher();
begin
  if p_from = p_to or pilot_private.staff_desk(p_from) is distinct from teacher or pilot_private.staff_desk(p_to) is distinct from teacher then
    raise exception 'Class access denied' using errcode = '42501';
  end if;
  delete from pilot_private.prototype_roster where teacher_id = teacher and class_id = p_from and student_id = p_student;
  if not found then raise exception 'Class access denied' using errcode = '42501'; end if;
  insert into pilot_private.prototype_roster (teacher_id, class_id, student_id) values (teacher, p_to, p_student) on conflict do nothing;
  -- Work already done in the new group stays only where the old group has none.
  delete from pilot_private.prototype_responses n where n.teacher_id = teacher and n.class_id = p_to and n.student_id = p_student
    and exists (select 1 from pilot_private.prototype_responses o where o.teacher_id = teacher and o.class_id = p_from
      and o.student_id = p_student and o.exercise_id = n.exercise_id);
  update pilot_private.prototype_responses set class_id = p_to where teacher_id = teacher and class_id = p_from and student_id = p_student;
  delete from pilot_private.prototype_completions n where n.teacher_id = teacher and n.class_id = p_to and n.student_id = p_student
    and exists (select 1 from pilot_private.prototype_completions o where o.teacher_id = teacher and o.class_id = p_from
      and o.student_id = p_student and o.lesson_id = n.lesson_id);
  update pilot_private.prototype_completions set class_id = p_to where teacher_id = teacher and class_id = p_from and student_id = p_student;
  update pilot_private.ai_checks set class_id = p_to where teacher_id = teacher and class_id = p_from and student_id = p_student;
end;
$$;

-- The curator of a group, by email; null takes the curator away. 'added': the account exists; 'invited': it will work after sign-up.
create or replace function public.prototype_set_curator(p_class text, p_email text) returns text
language plpgsql security definer set search_path to '' as $$
declare
  teacher uuid := pilot_private.require_teacher();
  address text := lower(btrim(p_email));
  person uuid;
  old_one uuid;
  title text;
begin
  select left(c->>'title', 120) into title from pilot_private.workspace_core w cross join lateral jsonb_array_elements(w.content->'classes') c
    where w.teacher_id = teacher and c->>'id' = p_class;
  if not found then raise exception 'Class access denied' using errcode = '42501'; end if;
  delete from pilot_private.group_curators where teacher_id = teacher and class_id = p_class returning user_id into old_one;
  if old_one is not null then perform pilot_private.bump_sync(array[old_one]); end if;
  if address is null or address = '' then
    perform pilot_private.bump_sync(pilot_private.sync_peers(teacher)); return 'removed';
  end if;
  if address !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(address) > 254 then raise exception 'Invalid email' using errcode = '22023'; end if;
  select p.user_id into person from auth.users u join public.pilot_profiles p on p.user_id = u.id
    where u.email = address and u.email_confirmed_at is not null;
  if person is not null then
    if exists (select 1 from pilot_private.teachers t where t.user_id = person) then raise exception 'This email is an admin' using errcode = 'LL002'; end if;
    if exists (select 1 from pilot_private.prototype_roster r where r.student_id = person) then raise exception 'This email is a student' using errcode = 'LL003'; end if;
    insert into pilot_private.curators (user_id) values (person) on conflict do nothing;
    delete from pilot_private.admin_requests where user_id = person;
    delete from pilot_private.curator_invites where email = address;
    insert into pilot_private.notices (user_id, sender_id, body, link) values (person, auth.uid(), 'Вы куратор группы «' || title || '»', '#/t/classes');
  end if;
  if person is null then insert into pilot_private.curator_invites (email) values (address) on conflict do nothing; end if;
  insert into pilot_private.group_curators (teacher_id, class_id, email, user_id) values (teacher, p_class, address, person);
  insert into pilot_private.letters (email, kind, data) values (address, 'curator', jsonb_build_object('group', title));
  perform pilot_private.bump_sync(pilot_private.sync_peers(teacher));
  return case when person is null then 'invited' else 'added' end;
end;
$$;

-- The list of curators: a person can be in it without a group.
create or replace function public.prototype_curator_add(p_email text) returns text
language plpgsql security definer set search_path to '' as $$
declare
  teacher uuid := pilot_private.require_teacher();
  address text := lower(btrim(p_email));
  person uuid;
begin
  if address is null or address !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(address) > 254 then raise exception 'Invalid email' using errcode = '22023'; end if;
  select p.user_id into person from auth.users u join public.pilot_profiles p on p.user_id = u.id
    where u.email = address and u.email_confirmed_at is not null;
  if person is null then
    insert into pilot_private.curator_invites (email) values (address) on conflict do nothing;
    if not found then return 'exists'; end if;
  else
    if exists (select 1 from pilot_private.teachers t where t.user_id = person) then raise exception 'This email is an admin' using errcode = 'LL002'; end if;
    if exists (select 1 from pilot_private.prototype_roster r where r.student_id = person) then raise exception 'This email is a student' using errcode = 'LL003'; end if;
    insert into pilot_private.curators (user_id) values (person) on conflict do nothing;
    if not found then return 'exists'; end if;
    delete from pilot_private.admin_requests where user_id = person;
    delete from pilot_private.curator_invites where email = address;
    insert into pilot_private.notices (user_id, sender_id, body, link) values (person, auth.uid(), 'Вас добавили в кураторы', '#/t/classes');
  end if;
  insert into pilot_private.letters (email, kind, data) values (address, 'curator', '{}'::jsonb);
  perform pilot_private.bump_sync(pilot_private.staff_of(teacher, null) || person);
  return case when person is null then 'invited' else 'added' end;
end;
$$;
-- Out of the list and out of all groups. The account and the reviews stay.
create or replace function public.prototype_curator_remove(p_email text) returns void
language plpgsql security definer set search_path to '' as $$
declare
  teacher uuid := pilot_private.require_teacher();
  address text := lower(btrim(p_email));
  person uuid;
begin
  select u.id into person from auth.users u where u.email = address;
  delete from pilot_private.group_curators g where g.email = address or g.user_id = person;
  delete from pilot_private.curator_invites where email = address;
  delete from pilot_private.curators where user_id = person;
  delete from pilot_private.letters where email = address and kind = 'curator' and sent_at is null;
  perform pilot_private.bump_sync(pilot_private.sync_peers(teacher));
  if person is not null then perform pilot_private.bump_sync(array[person]); end if;
end;
$$;

-- An admin answers the request of a new admin.
create or replace function public.prototype_admin_answer(p_user uuid, p_yes boolean) returns void
language plpgsql security definer set search_path to '' as $$
declare teacher uuid := pilot_private.require_teacher();
begin
  update pilot_private.admin_requests set state = 'no' where user_id = p_user and state = 'wait';
  if not found then raise exception 'No such request' using errcode = '42501'; end if;
  if p_yes then
    delete from pilot_private.admin_requests where user_id = p_user;
    insert into pilot_private.teachers (user_id, desk_id) values (p_user, teacher) on conflict do nothing;
    insert into pilot_private.letters (email, kind) select u.email, 'admin-yes' from auth.users u where u.id = p_user;
  end if;
  perform pilot_private.bump_sync(pilot_private.staff_of(teacher, null) || p_user);
end;
$$;

-- Takes the rights of another admin away (not of the first one, who holds the lessons).
create or replace function public.prototype_admin_remove(p_user uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare teacher uuid := pilot_private.require_teacher();
begin
  delete from pilot_private.teachers where user_id = p_user and desk_id = teacher and user_id <> auth.uid();
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform pilot_private.bump_sync(pilot_private.staff_of(teacher, null) || p_user);
end;
$$;

-- A bell message to people of a group; students can only write to the staff of their own group, and the message starts with their name.
create or replace function public.prototype_notify(p_class text, p_users uuid[], p_text text, p_link text) returns void
language plpgsql security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
  desk uuid := pilot_private.staff_desk(p_class);
  body text := btrim(coalesce(p_text, ''));
  who text;
  targets uuid[];
begin
  if length(body) not between 1 and 300 or coalesce(p_link, '') !~ '^(#/[A-Za-z0-9_/?=&%.|-]{0,200})?$' then
    raise exception 'Invalid response' using errcode = '22023';
  end if;
  if desk is not null then
    targets := array(select r.student_id from pilot_private.prototype_roster r where r.teacher_id = desk and r.class_id = p_class and r.student_id = any (p_users));
  else
    -- To the curator; to the admins only while the group has no curator.
    select coalesce((select array[g.user_id] from pilot_private.group_curators g where g.teacher_id = r.teacher_id and g.class_id = r.class_id and g.user_id is not null),
      pilot_private.staff_of(r.teacher_id, r.class_id)) into targets
      from pilot_private.prototype_roster r where r.class_id = p_class and r.student_id = actor limit 1;
    if targets is null then raise exception 'Assignment access denied' using errcode = '42501'; end if;
    if (select count(*) from pilot_private.notices n where n.sender_id = actor and n.created_at > now() - interval '1 hour') > 300 then return; end if;
    select p.display_name into who from public.pilot_profiles p where p.user_id = actor;
    if not starts_with(body, who) then body := who || ': ' || body; end if;
  end if;
  insert into pilot_private.notices (user_id, sender_id, body, link) select x, actor, body, coalesce(p_link, '') from unnest(targets) x;
  delete from pilot_private.notices n where n.user_id = any (targets) and n.created_at < now() - interval '30 days';
  perform pilot_private.bump_sync(targets);
end;
$$;

-- 8. Only for Edge Functions (service_role) ---------------------------------------------------------

create or replace function public.prototype_letters_take() returns jsonb
language sql security definer set search_path to '' as $$
  with mine as (select l.id from pilot_private.letters l where l.sent_at is null and l.tries < 5
      and (l.taken_at is null or l.taken_at < now() - interval '5 minutes') and l.created_at > now() - interval '3 days'
    order by l.created_at limit 20 for update skip locked),
  taken as (update pilot_private.letters l set taken_at = now(), tries = l.tries + 1 from mine where l.id = mine.id returning l.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'kind', kind, 'data', data)), '[]'::jsonb) from taken;
$$;
create or replace function public.prototype_letter_sent(p_id uuid) returns void
language sql security definer set search_path to '' as $$
  -- The address is not needed any more.
  update pilot_private.letters set sent_at = now(), email = '', data = '{}'::jsonb where id = p_id;
$$;

create or replace function pilot_private.desk_move(old uuid, heir uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  -- The lessons, groups and answers move to another admin, who becomes the first one. Links to lesson files stay as they are.
  insert into pilot_private.prototype_workspaces as h (teacher_id, revision, content)
    select heir, w.revision + 1, w.content || jsonb_build_object(
      'classes', (select coalesce(jsonb_agg(c || jsonb_build_object('teacherId', heir) order by n), '[]'::jsonb) from jsonb_array_elements(coalesce(w.content->'classes', '[]'::jsonb)) with ordinality x(c, n)),
      'materials', (select coalesce(jsonb_agg(m || jsonb_build_object('ownerId', heir) order by n), '[]'::jsonb) from jsonb_array_elements(coalesce(w.content->'materials', '[]'::jsonb)) with ordinality x(m, n)))
    from pilot_private.prototype_workspaces w where w.teacher_id = old
    on conflict (teacher_id) do update set content = excluded.content, revision = greatest(h.revision, excluded.revision) + 1;
  update pilot_private.prototype_roster set teacher_id = heir where teacher_id = old;
  update pilot_private.prototype_responses set teacher_id = heir where teacher_id = old;
  update pilot_private.prototype_completions set teacher_id = heir where teacher_id = old;
  update pilot_private.group_curators set teacher_id = heir where teacher_id = old;
  update pilot_private.ai_checks set teacher_id = heir where teacher_id = old;
  insert into pilot_private.ai_teachers (teacher_id) select heir from pilot_private.ai_teachers where teacher_id = old on conflict do nothing;
  delete from pilot_private.class_marks where teacher_id = old;
  update pilot_private.teachers set desk_id = heir where desk_id = old and user_id <> heir;
  update pilot_private.teachers set desk_id = null where user_id = heir;
  update pilot_private.teachers set desk_id = heir where user_id = old;
  delete from pilot_private.prototype_workspaces where teacher_id = old;
  perform pilot_private.bump_sync(pilot_private.sync_peers(heir));
end;
$$;
-- The first admin gives their place to another admin and stays an ordinary one.
create or replace function public.prototype_admin_first(p_user uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare mine uuid := auth.uid();
begin
  perform pilot_private.require_teacher();
  perform 1 from pilot_private.teachers for update;
  if pilot_private.desk_of(mine) is distinct from mine or not exists (select 1 from pilot_private.teachers where user_id = p_user and user_id <> mine and desk_id = mine)
    then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform pilot_private.desk_move(mine, p_user);
end;
$$;

-- Everything that must be settled before an account is deleted. The account itself and its files go through the Auth and Storage services.
create or replace function public.prototype_leave(p_user uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare
  heir uuid;
  address text;
begin
  select lower(email) into address from auth.users where id = p_user;
  if not found then return; end if;
  if exists (select 1 from pilot_private.teachers where user_id = p_user) then
    perform 1 from pilot_private.teachers for update;
    if pilot_private.desk_of(p_user) = p_user then
      select t.user_id into heir from pilot_private.teachers t join auth.users u on u.id = t.user_id where t.desk_id = p_user order by u.created_at limit 1;
      if heir is null then raise exception 'The last admin' using errcode = 'LL004'; end if;
      perform pilot_private.desk_move(p_user, heir);
    end if;
  end if;
  perform pilot_private.bump_sync(array_remove(pilot_private.sync_peers(p_user), p_user));
  delete from pilot_private.group_curators where email = address or user_id = p_user;
  delete from pilot_private.curator_invites where email = address;
  delete from pilot_private.letters where lower(email) = address or lower(data->>'email') = address;
  delete from public.pilot_classes where teacher_id = p_user;   -- the tables of the very first version, not used by the site
  delete from pilot_private.sync_marks where user_id = p_user;
end;
$$;

revoke all on function pilot_private.desk_of(uuid), pilot_private.staff_desk(text), pilot_private.staff_of(uuid, text), pilot_private.desk_move(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.prototype_comment(text, text, uuid, text, integer), public.prototype_move_student(text, text, uuid), public.prototype_set_curator(text, text), public.prototype_curator_add(text), public.prototype_curator_remove(text),
  public.prototype_admin_answer(uuid, boolean), public.prototype_admin_remove(uuid), public.prototype_admin_first(uuid), public.prototype_notify(text, uuid[], text, text),
  public.prototype_letters_take(), public.prototype_letter_sent(uuid), public.prototype_leave(uuid) from public, anon, authenticated, service_role;
grant execute on function public.prototype_comment(text, text, uuid, text, integer), public.prototype_move_student(text, text, uuid), public.prototype_set_curator(text, text), public.prototype_curator_add(text), public.prototype_curator_remove(text),
  public.prototype_admin_answer(uuid, boolean), public.prototype_admin_remove(uuid), public.prototype_admin_first(uuid), public.prototype_notify(text, uuid[], text, text) to authenticated;
grant execute on function public.prototype_letters_take(), public.prototype_letter_sent(uuid), public.prototype_leave(uuid) to service_role;

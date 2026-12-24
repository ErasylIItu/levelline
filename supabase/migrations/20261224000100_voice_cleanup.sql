-- Voice recordings are deleted 3 months after the end of a student's course (contract, annex 1, item 11; decided 2026-12-24).
-- Off until an admin turns it on. Only sound goes: marks, reviews, written answers, photos, word pictures and the AI's text stay.
-- The end of the course = start + 4 months + frozen days. While the access is open (extended by the admin) nothing is deleted.
-- No start date = nothing is deleted; the admin sees such students. A deleted recording is written as "gone" in the answer.
-- The files themselves are deleted by the Edge Function "voice-cleanup" through the Storage API: SQL may not delete them.

create table if not exists pilot_private.voice_cleanup (
  teacher_id uuid primary key,
  enabled boolean not null default false,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  checked_at timestamptz                          -- the last time there was nothing left to delete
);
-- How much was deleted on which day. No names.
create table if not exists pilot_private.voice_cleanup_log (
  teacher_id uuid not null,
  day date not null,
  students integer not null default 0,
  files integer not null default 0,
  primary key (teacher_id, day)
);
alter table pilot_private.voice_cleanup enable row level security;
alter table pilot_private.voice_cleanup_log enable row level security;
revoke all on pilot_private.voice_cleanup, pilot_private.voice_cleanup_log from public, anon, authenticated;

-- The day from which the recordings may be deleted; null without a start date.
create or replace function pilot_private.voice_due(t jsonb) returns date
language sql immutable set search_path to '' as $$
  select greatest(
    (((t->>'start')::date + interval '4 months')::date
      + (pilot_private.term_until(t - 'until') - ((t->>'start')::date + interval '5 months')::date)   -- frozen days
      + interval '3 months')::date,
    pilot_private.term_until(t))
  where nullif(t->>'start', '') is not null;
$$;

-- Every student of a workspace with recordings or without a start date: due day, files, answers that still have sound.
create or replace function pilot_private.voice_plan(p_desk uuid)
returns table (student_id uuid, due date, files text[], recordings integer)
language sql stable security definer set search_path to '' as $$
  with people as (
    select r.student_id from pilot_private.prototype_roster r where r.teacher_id = p_desk
    union select s.student_id from pilot_private.student_terms s where s.teacher_id = p_desk
    union select a.student_id from pilot_private.prototype_responses a where a.teacher_id = p_desk and a.answer->'v'->>'audio' <> 'gone'
  ), refs as (
    select a.student_id, a.answer->'v'->>'audio' as ref from pilot_private.prototype_responses a where a.answer->'v'->>'audio' <> 'gone'
    union select a.student_id, a.answer->'v'->>'audio' from pilot_private.answer_attempts a where a.answer->'v'->>'audio' <> 'gone'
    union select k.student_id, k.answer from pilot_private.ai_checks k where k.speaking and k.answer <> 'gone'
  ), sounds as (
    -- Sent, repeated, checked by the AI, and recordings that were uploaded but never sent.
    select r.student_id, case when r.ref like 'storage:answers/' || r.student_id::text || '/%' then substr(r.ref, 17) end as name, r.ref
      from refs r
    union
    select p.student_id, o.name, 'storage:answers/' || o.name
      from storage.objects o join people p on p.student_id::text = split_part(o.name, '/', 1)
      where o.bucket_id = 'answers' and o.metadata->>'mimetype' like 'audio/%'
  )
  select p.student_id, pilot_private.voice_due(t.term),
    coalesce(array_agg(s.name order by s.name) filter (where s.name is not null), '{}'), count(s.ref)::integer
  from people p
  left join pilot_private.student_terms t on t.teacher_id = p_desk and t.student_id = p.student_id
  left join sounds s on s.student_id = p.student_id
  -- The files belong to the person, not to the workspace: someone who still studies in another live workspace is left alone.
  where not exists (select 1 from pilot_private.prototype_roster r
      left join pilot_private.student_terms x on x.teacher_id = r.teacher_id and x.student_id = r.student_id
    where r.student_id = p.student_id and r.teacher_id <> p_desk and pilot_private.desk_of(r.teacher_id) = r.teacher_id
      and coalesce(pilot_private.voice_due(x.term) > pilot_private.kz_today(), true))
  group by p.student_id, t.term;
$$;
revoke all on function pilot_private.voice_due(jsonb), pilot_private.voice_plan(uuid) from public, anon, authenticated;

-- What the admin sees before and after turning it on.
create or replace function public.prototype_voice_admin() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare desk uuid := pilot_private.desk_of(auth.uid());
begin
  if desk is null then raise exception 'Admin access required' using errcode = '42501'; end if;
  return (with plan as materialized (
      select v.*, coalesce(p.display_name, '') as name, v.due <= pilot_private.kz_today() as ready
      from pilot_private.voice_plan(desk) v left join public.pilot_profiles p on p.user_id = v.student_id)
    select jsonb_build_object(
      'on', coalesce((select c.enabled from pilot_private.voice_cleanup c where c.teacher_id = desk), false),
      'now', coalesce((select jsonb_agg(jsonb_build_object('id', student_id, 'name', name, 'due', due, 'n', recordings) order by due, name)
        from plan where ready and recordings > 0), '[]'::jsonb),
      'nodate', coalesce((select jsonb_agg(jsonb_build_object('id', student_id, 'name', name, 'n', recordings) order by name)
        from plan where due is null), '[]'::jsonb),
      'later', (select jsonb_build_object('n', coalesce(sum(recordings), 0), 'next', min(due)) from plan where not ready and recordings > 0),
      'log', coalesce((select jsonb_agg(jsonb_build_object('day', l.day, 'students', l.students, 'files', l.files) order by l.day desc)
        from (select * from pilot_private.voice_cleanup_log g where g.teacher_id = desk order by g.day desc limit 5) l), '[]'::jsonb)));
end;
$$;

create or replace function public.prototype_voice_set(p_on boolean) returns void
language plpgsql security definer set search_path to '' as $$
declare desk uuid := pilot_private.desk_of(auth.uid());
begin
  if desk is null then raise exception 'Admin access required' using errcode = '42501'; end if;
  if p_on is null then raise exception 'Invalid value' using errcode = '22023'; end if;
  insert into pilot_private.voice_cleanup (teacher_id, enabled, changed_by) values (desk, p_on, auth.uid())
    on conflict (teacher_id) do update set enabled = excluded.enabled, changed_by = excluded.changed_by, changed_at = now(), checked_at = null;
end;
$$;

-- For the Edge Function only: students whose time has come, a few at a time, in workspaces where the admin turned it on.
create or replace function public.prototype_voice_take() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  c record;
  found_now jsonb;
begin
  for c in select v.teacher_id from pilot_private.voice_cleanup v
    where v.enabled and (v.checked_at is null or v.checked_at < now() - interval '1 hour') loop
    select jsonb_agg(jsonb_build_object('desk', c.teacher_id, 'student', p.student_id, 'files', to_jsonb(p.files))) into found_now
      from (select * from pilot_private.voice_plan(c.teacher_id) q
        where q.due <= pilot_private.kz_today() and q.recordings > 0 order by q.due, q.student_id limit 20) p;
    if found_now is not null then return found_now; end if;
    update pilot_private.voice_cleanup set checked_at = now() where teacher_id = c.teacher_id;
  end loop;
  return '[]'::jsonb;
end;
$$;

-- For the Edge Function only: the files are deleted. An answer is marked only when its file is really no longer there.
create or replace function public.prototype_voice_done(p_desk uuid, p_student uuid, p_removed integer) returns void
language plpgsql security definer set search_path to '' as $$
declare here text[];
begin
  select coalesce(array_agg('storage:answers/' || o.name), '{}') into here from storage.objects o
    where o.bucket_id = 'answers' and split_part(o.name, '/', 1) = p_student::text;
  update pilot_private.prototype_responses set answer = jsonb_set(answer, '{v,audio}', '"gone"')
    where student_id = p_student and answer->'v'->>'audio' <> 'gone' and answer->'v'->>'audio' <> all(here);
  update pilot_private.answer_attempts set answer = jsonb_set(answer, '{v,audio}', '"gone"')
    where student_id = p_student and answer->'v'->>'audio' <> 'gone' and answer->'v'->>'audio' <> all(here);
  update pilot_private.ai_checks set answer = 'gone'
    where student_id = p_student and speaking and answer <> 'gone' and answer <> all(here);
  insert into pilot_private.voice_cleanup_log as l (teacher_id, day, students, files)
    values (p_desk, pilot_private.kz_today(), 1, greatest(coalesce(p_removed, 0), 0))
    on conflict (teacher_id, day) do update set students = l.students + 1, files = l.files + excluded.files;
end;
$$;
revoke all on function public.prototype_voice_admin(), public.prototype_voice_set(boolean), public.prototype_voice_take(),
  public.prototype_voice_done(uuid, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.prototype_voice_admin(), public.prototype_voice_set(boolean) to authenticated;
grant execute on function public.prototype_voice_take(), public.prototype_voice_done(uuid, uuid, integer) to service_role;

-- Fix: when the first place goes to another admin (the handover to the client), the study dates and the earlier attempts stayed
-- behind with the old one. Same as in 20261219000300_lesson_reviews.sql plus them and the settings above.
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
  update pilot_private.lesson_reviews set teacher_id = heir where teacher_id = old;
  delete from pilot_private.student_terms h using pilot_private.student_terms o where h.teacher_id = heir and o.teacher_id = old and h.student_id = o.student_id;
  update pilot_private.student_terms set teacher_id = heir where teacher_id = old;
  update pilot_private.answer_attempts set teacher_id = heir where teacher_id = old;
  delete from pilot_private.voice_cleanup where teacher_id = heir and exists (select 1 from pilot_private.voice_cleanup where teacher_id = old);
  update pilot_private.voice_cleanup set teacher_id = heir where teacher_id = old;
  delete from pilot_private.voice_cleanup_log where teacher_id = heir and exists (select 1 from pilot_private.voice_cleanup_log where teacher_id = old);
  update pilot_private.voice_cleanup_log set teacher_id = heir where teacher_id = old;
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

-- Files live in Supabase Storage instead of inside lesson JSON.
--   lesson-media: public files a teacher adds to lessons (audio, images, video, PDF).
--                 Path: <teacher uid>/<random>.<ext>. Only teachers write into their own folder.
--   answers:      private student answers (voice recordings, photos).
--                 Path: <student uid>/<random>.<ext>. The student and their teachers can read.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('lesson-media', 'lesson-media', true, 52428800,
    array['audio/*', 'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime', 'application/pdf']),
  ('answers', 'answers', false, 15728640, array['audio/*', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Small helper schema used only by storage policies (not exposed through the API).
create schema if not exists pilot_policy;
revoke all on schema pilot_policy from public;
grant usage on schema pilot_policy to authenticated;

create or replace function pilot_policy.is_teacher()
 returns boolean language sql stable security definer set search_path to '' as $$
  select exists(select 1 from pilot_private.teachers t where t.user_id = (select auth.uid()));
$$;

create or replace function pilot_policy.teaches_student(student text)
 returns boolean language sql stable security definer set search_path to '' as $$
  select exists(select 1 from pilot_private.prototype_roster r
    where r.teacher_id = (select auth.uid()) and r.student_id::text = student);
$$;

revoke all on function pilot_policy.is_teacher() from public;
revoke all on function pilot_policy.teaches_student(text) from public;
grant execute on function pilot_policy.is_teacher() to authenticated;
grant execute on function pilot_policy.teaches_student(text) to authenticated;

drop policy if exists "lesson media insert" on storage.objects;
drop policy if exists "lesson media select own" on storage.objects;
drop policy if exists "lesson media delete" on storage.objects;
drop policy if exists "answers insert" on storage.objects;
drop policy if exists "answers select" on storage.objects;
drop policy if exists "answers delete" on storage.objects;

create policy "lesson media insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'lesson-media' and (storage.foldername(name))[1] = (select auth.uid())::text
    and pilot_policy.is_teacher());
create policy "lesson media select own" on storage.objects for select to authenticated
  using (bucket_id = 'lesson-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "lesson media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'lesson-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "answers insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'answers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "answers select" on storage.objects for select to authenticated
  using (bucket_id = 'answers' and ((storage.foldername(name))[1] = (select auth.uid())::text
    or pilot_policy.teaches_student((storage.foldername(name))[1])));
create policy "answers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'answers' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- prototype_submit: besides inline data, accept a file the student stored in their own answers folder.
do $migration$
declare
  definition text := pg_get_functiondef('public.prototype_submit(text,text,text,jsonb)'::regprocedure);
  patched text;
begin
  if position('storage:answers/' in definition) > 0 then return; end if;
  patched := regexp_replace(definition,
    $re$\(p_value->>'(audio|img)'\) !~ ('[^']*')$re$,
    $rep$((p_value->>'\1') !~ \2 and (p_value->>'\1') !~ ('^storage:answers/' || actor::text || '/[A-Za-z0-9_-]{8,80}\.[a-z0-9]{2,5}$'))$rep$,
    'g');
  if patched = definition then raise exception 'prototype_submit media check not found'; end if;
  execute patched;
end;
$migration$;

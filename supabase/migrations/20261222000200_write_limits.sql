-- r80, code check 2026-12-21 (docs/ПРОВЕРКА-КОДА-2026-12-21.md): limits on what one person can write.
-- Anyone on the internet can create an account (it waits for approval), and before this every signed-in account could
-- upload any number of 15 MB files and store up to 20000 words of 300 KB. Live numbers on 2026-12-21, for scale:
-- the most anyone had was 18 files (9 in one day, the biggest 576 KB) and 92 KB of words (the biggest word 28 KB).
-- Test: node tools/test-db/attack-test.mjs (no BROKEN lines), node tools/test-db/roles-test.mjs.

-- A member is a person the school let in: an admin or a curator, or a student who is in a group.
-- An account that only signed up (waiting, or never opened the site) is not a member.
create or replace function pilot_private.is_member(person uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select person is not null and (pilot_private.is_staff(person)
    or exists (select 1 from pilot_private.prototype_roster r where r.student_id = person));
$$;
revoke all on function pilot_private.is_member(uuid) from public, anon, authenticated;

-- В1. Voice and photo answers: only members, at most 60 files a day and 300 MB in all per person.
create or replace function pilot_policy.answers_upload_ok() returns boolean
language sql stable security definer set search_path to '' as $$
  select pilot_private.is_member((select auth.uid()))
    and (select count(*) from storage.objects o where o.bucket_id = 'answers'
           and (storage.foldername(o.name))[1] = (select auth.uid())::text and o.created_at > now() - interval '1 day') < 60
    and (select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o where o.bucket_id = 'answers'
           and (storage.foldername(o.name))[1] = (select auth.uid())::text) < 300 * 1024 * 1024;
$$;
revoke all on function pilot_policy.answers_upload_ok() from public, anon;
grant execute on function pilot_policy.answers_upload_ok() to authenticated;

drop policy if exists "answers insert" on storage.objects;
create policy "answers insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'answers' and (storage.foldername(name))[1] = (select auth.uid())::text and pilot_policy.answers_upload_ok());

-- С2. A student cannot delete a recording after sending it. The site never deletes answers;
-- the files go only with the account (delete-account uses the server key).
drop policy if exists "answers delete" on storage.objects;

-- В2. Words: only members; one word up to 200 KB (with its picture), all words of a person up to 10 MB.
create or replace function public.prototype_words_save(p_put jsonb, p_drop text[])
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if not pilot_private.is_member(actor) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_put, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_put, '[]'::jsonb)) > 20000
    or coalesce(array_length(p_drop, 1), 0) > 20000
    or exists (select 1 from jsonb_array_elements(coalesce(p_put, '[]'::jsonb)) w
      where jsonb_typeof(w) <> 'object' or length(coalesce(w->>'id', '')) not between 1 and 80 or octet_length(w::text) > 200000) then
    raise exception 'Invalid words' using errcode = '22023';
  end if;
  if coalesce(array_length(p_drop, 1), 0) > 0 then
    delete from pilot_private.student_words where user_id = actor and word_id = any (p_drop);
  end if;
  insert into pilot_private.student_words as s (user_id, word_id, data, updated_at)
    select distinct on (w->>'id') actor, w->>'id', w, now() from jsonb_array_elements(coalesce(p_put, '[]'::jsonb)) w order by w->>'id'
    on conflict (user_id, word_id) do update set data = excluded.data, updated_at = excluded.updated_at;
  if (select count(*) from pilot_private.student_words where user_id = actor) > 20000
    or (select sum(octet_length(data::text)) from pilot_private.student_words where user_id = actor) > 10 * 1024 * 1024 then
    raise exception 'Too many words' using errcode = '22023';
  end if;
  -- The other devices of this person learn that something changed.
  perform pilot_private.bump_sync(array[actor]);
end;
$function$;

-- С1. Settings: a person who is not a member yet keeps at most 20 KB (the language and the like).
create or replace function public.prototype_save_personal(p_content jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  perform public.pilot_setup_profile();
  if jsonb_typeof(p_content) is distinct from 'object' or octet_length(p_content::text) > 2500000
    or (octet_length(p_content::text) > 20000 and not pilot_private.is_member(auth.uid())) then
    raise exception 'Invalid preferences' using errcode = '22023';
  end if;
  -- An older page still sends all its words here: they replace the student's words as a whole, as before.
  if jsonb_typeof(p_content->'words') = 'array' then
    if not pilot_private.is_member(auth.uid()) then raise exception 'Not allowed' using errcode = '42501'; end if;
    perform pilot_private.words_replace(auth.uid(), p_content->'words');
  end if;
  insert into pilot_private.prototype_preferences (user_id,content) values (auth.uid(),p_content - 'words')
    on conflict (user_id) do update set content = excluded.content;
end;
$function$;

-- С3. A student's messages to the staff: at most 30 an hour (was 300). The rest of the function is as before.
create or replace function public.prototype_notify(p_class text, p_users uuid[], p_text text, p_link text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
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
    if (select count(*) from pilot_private.notices n where n.sender_id = actor and n.created_at > now() - interval '1 hour') >= 30 then return; end if;
    select p.display_name into who from public.pilot_profiles p where p.user_id = actor;
    if not starts_with(body, who) then body := who || ': ' || body; end if;
  end if;
  insert into pilot_private.notices (user_id, sender_id, body, link) select x, actor, body, coalesce(p_link, '') from unnest(targets) x;
  delete from pilot_private.notices n where n.user_id = any (targets) and n.created_at < now() - interval '30 days';
  perform pilot_private.bump_sync(targets);
end;
$function$;

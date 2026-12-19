-- The teacher's page sends only what changed, not every lesson.
--
-- prototype_save takes the whole workspace on every change: about 3 MB for 77 lessons, and it refuses more than
-- 12.5 MB, which is about 300 lessons. prototype_save_part takes a patch and puts it into the stored workspace:
--   lessons, keys, publicLessons   objects with the changed lessons only
--   removed                        ids of deleted lessons
--   classes, materials, events     whole lists, only when they changed
--   format                         version of the rules that make keys and publicLessons out of lessons (CLOUD_FORMAT
--                                  in cloud.js). When the stored version is another one, the answer is LL001 and the
--                                  page sends all lessons again: several patches with "full", the last one has "format".
-- prototype_save stays as it was for pages that are already open. Goes before the site code that calls this function.

create or replace function public.prototype_save_part(p_revision integer, p_patch jsonb) returns integer
 language plpgsql security definer set search_path to '' as $function$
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
  foreach part in array array['classes', 'materials', 'events'] loop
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
  foreach part in array array['classes', 'materials', 'events'] loop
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
revoke all on function public.prototype_save_part(integer, jsonb) from public, anon;
grant execute on function public.prototype_save_part(integer, jsonb) to authenticated;

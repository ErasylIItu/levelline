-- Answers no longer unpack the whole workspace.
--
-- prototype_workspaces.content holds every lesson of a teacher in one value (750 kB for the A2 class), and each
-- answer of a student unpacked all of it several times. On 2026-12-12 that stopped the site at about 150 students
-- at once. Now a trigger keeps the same data cut into small pieces, and students' requests read only those:
--   workspace_core     classes + the keys of final tests (needed to know which lessons are open)
--   workspace_lessons  one row per lesson: its answer keys and its public version
-- prototype_workspaces stays the only place that is written; the pieces are rebuilt on every change.

create table if not exists pilot_private.workspace_core (
  teacher_id uuid primary key references pilot_private.prototype_workspaces(teacher_id) on delete cascade,
  content jsonb not null
);
create table if not exists pilot_private.workspace_lessons (
  teacher_id uuid not null references pilot_private.prototype_workspaces(teacher_id) on delete cascade,
  lesson_id text not null,
  keys jsonb,
  public jsonb,
  primary key (teacher_id, lesson_id)
);
alter table pilot_private.workspace_core enable row level security;
alter table pilot_private.workspace_lessons enable row level security;
revoke all on pilot_private.workspace_core, pilot_private.workspace_lessons from public, anon, authenticated;

create or replace function pilot_private.workspace_split() returns trigger
 language plpgsql security definer set search_path to '' as $function$
declare
  all_keys jsonb := case when jsonb_typeof(new.content->'keys') = 'object' then new.content->'keys' else '{}'::jsonb end;
  all_public jsonb := case when jsonb_typeof(new.content->'publicLessons') = 'object' then new.content->'publicLessons' else '{}'::jsonb end;
  finals jsonb;
begin
  select coalesce(jsonb_object_agg(x.lesson, x.marks), '{}'::jsonb) into finals from (
    select l.key as lesson, jsonb_object_agg(e.key, e.value) as marks
    from jsonb_each(all_keys) l
    cross join lateral jsonb_each(case when jsonb_typeof(l.value) = 'object' then l.value else '{}'::jsonb end) e
    where e.value->'final' = 'true'::jsonb
    group by l.key) x;
  insert into pilot_private.workspace_core as c (teacher_id, content)
    values (new.teacher_id, jsonb_build_object('keys', finals,
      'classes', case when jsonb_typeof(new.content->'classes') = 'array' then new.content->'classes' else '[]'::jsonb end))
    on conflict (teacher_id) do update set content = excluded.content where c.content is distinct from excluded.content;
  delete from pilot_private.workspace_lessons w
    where w.teacher_id = new.teacher_id and not (all_keys ? w.lesson_id) and not (all_public ? w.lesson_id);
  insert into pilot_private.workspace_lessons as w (teacher_id, lesson_id, keys, public)
    select new.teacher_id, coalesce(k.key, p.key), k.value, p.value
    from jsonb_each(all_keys) k full join jsonb_each(all_public) p on p.key = k.key
    on conflict (teacher_id, lesson_id) do update set keys = excluded.keys, public = excluded.public
      where w.keys is distinct from excluded.keys or w.public is distinct from excluded.public;
  return null;
end;
$function$;
revoke all on function pilot_private.workspace_split() from public, anon, authenticated;

drop trigger if exists workspace_split on pilot_private.prototype_workspaces;
create trigger workspace_split after insert or update of content on pilot_private.prototype_workspaces
  for each row execute function pilot_private.workspace_split();

-- Fill the pieces for the workspaces that already exist, without telling open pages that something changed.
alter table pilot_private.prototype_workspaces disable trigger sync_touch;
update pilot_private.prototype_workspaces set content = content;
alter table pilot_private.prototype_workspaces enable trigger sync_touch;

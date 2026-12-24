-- 2026-12-25. LIVE since 2026-12-25 (answers_ready), the site uses it from r88.
-- The counters of a big workspace: the outcome of all answers of a group is kept ready instead of being counted again for every admin.
--
-- With 1000 students (510,000 answers) one admin cost the database 2.5 s, ten admins at once 6-8 s, again every 12-18 minutes for every open page.
-- Now the database keeps the last result of each group (answers_ready) and gives it out together with what has changed since then ('news').
-- The result is counted by the same function as before (pilot_private.answers_light), so there is still only one place that counts.
-- A kept result is thrown away when it is older than 15 minutes, when the exercises of the lessons change (sig), or when an answer
-- or a finished lesson is deleted or moved to another group. It holds nothing that cannot be counted again, so it is not logged (unlogged).

create unlogged table if not exists pilot_private.answers_ready (
  teacher_id uuid not null,
  class_id text not null,
  at timestamptz not null,
  sig text not null,
  body json not null,
  primary key (teacher_id, class_id)
);
alter table pilot_private.answers_ready enable row level security;
revoke all on pilot_private.answers_ready from public, anon, authenticated;

create or replace function pilot_private.answers_ready_drop() returns trigger
 language plpgsql security definer set search_path to '' as $$
begin
  delete from pilot_private.answers_ready r where r.teacher_id = old.teacher_id and r.class_id = old.class_id;
  if tg_op = 'UPDATE' then delete from pilot_private.answers_ready r where r.teacher_id = new.teacher_id and r.class_id = new.class_id; end if;
  return null;
end $$;
revoke all on function pilot_private.answers_ready_drop() from public, anon, authenticated;
do $do$
declare t text;
begin
  foreach t in array array['prototype_responses', 'prototype_completions', 'lesson_scores'] loop
    execute format('drop trigger if exists answers_ready_gone on pilot_private.%I', t);
    execute format('create trigger answers_ready_gone after delete on pilot_private.%I for each row execute function pilot_private.answers_ready_drop()', t);
    execute format('drop trigger if exists answers_ready_moved on pilot_private.%I', t);
    execute format('create trigger answers_ready_moved after update of teacher_id, class_id on pilot_private.%I for each row
      when (old.teacher_id is distinct from new.teacher_id or old.class_id is distinct from new.class_id) execute function pilot_private.answers_ready_drop()', t);
  end loop;
end $do$;

-- One item a group: 'ready' is what prototype_answers_part gives for that group, 'news' is what prototype_answers_light gives with p_since
-- (null when the result was counted just now). p_fresh: count again whatever is kept.
create or replace function public.prototype_answers_ready(p_groups text[], p_fresh boolean default false) returns json
 language plpgsql security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
  account record;
  desk uuid;
  mine text[];
  now_sig text;
  g text;
  kept_at timestamptz;
  kept_body json;
  parts json[] := '{}';
  part json;
begin
  select * into account from public.pilot_setup_profile();
  if not coalesce(account.is_teacher, false) and not exists (select 1 from pilot_private.curators x where x.user_id = actor) then
    raise exception 'Staff access required' using errcode = '42501';
  end if;
  desk := coalesce(pilot_private.desk_of(actor),
    (select x.teacher_id from pilot_private.group_curators x where x.user_id = actor order by x.added_at limit 1));
  -- Only the groups this person may see. Always in the same order: two admins never wait for each other in a circle.
  mine := array(select distinct c->>'id' from pilot_private.workspace_core w cross join lateral jsonb_array_elements(w.content->'classes') c
    where w.teacher_id = desk and c->>'id' = any(p_groups) and (coalesce(account.is_teacher, false) or exists (select 1 from pilot_private.group_curators x
      where x.teacher_id = desk and x.class_id = c->>'id' and x.user_id = actor)) order by 1);
  now_sig := coalesce((select md5(string_agg(f.lesson_id || f.exs::text, '|' order by f.lesson_id)) from pilot_private.workspace_full f where f.teacher_id = desk), '');
  foreach g in array mine loop
    kept_at := null;
    if not coalesce(p_fresh, false) then
      select r.at, r.body into kept_at, kept_body from pilot_private.answers_ready r where r.teacher_id = desk and r.class_id = g and r.sig = now_sig and r.at > now() - interval '15 minutes';
    end if;
    if kept_at is null then
      -- Ten admins at the same moment: one counts, the others wait and take the result.
      perform pg_advisory_xact_lock(hashtextextended('answers_ready|' || desk || '|' || g, 0));
      if not coalesce(p_fresh, false) then
        select r.at, r.body into kept_at, kept_body from pilot_private.answers_ready r where r.teacher_id = desk and r.class_id = g and r.sig = now_sig and r.at > now() - interval '15 minutes';
      end if;
    end if;
    if kept_at is null then
      part := pilot_private.answers_light(null, array[g]);
      insert into pilot_private.answers_ready as r (teacher_id, class_id, at, sig, body) values (desk, g, now(), now_sig, part)
        on conflict (teacher_id, class_id) do update set at = excluded.at, sig = excluded.sig, body = excluded.body;
      parts := array_append(parts, json_build_object('id', g, 'ready', part, 'news', null));
    else
      parts := array_append(parts, json_build_object('id', g, 'ready', kept_body,
        'news', pilot_private.answers_light((extract(epoch from kept_at) * 1000)::bigint, array[g])));
    end if;
  end loop;
  return coalesce(array_to_json(parts), '[]'::json);
end $$;
revoke all on function public.prototype_answers_ready(text[], boolean) from public, anon;
grant execute on function public.prototype_answers_ready(text[], boolean) to authenticated;

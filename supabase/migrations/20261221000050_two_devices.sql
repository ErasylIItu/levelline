-- A student signs in from at most two devices (client's wish, decided by the owner 2026-12-21).
-- A device = one sign-in (the session_id of the Supabase token). The third sign-in logs out the earliest one:
-- its row is marked kicked, the page there signs out and says why, and the server refuses its answers.
-- Curators and admins are not limited. The admin sees the devices of a student and can reset them.
-- Not watertight: it stops ordinary sharing of a paid account, not a person who rewrites the page.

create table if not exists pilot_private.student_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  label text not null default '' check (length(label) <= 80),
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  kicked_at timestamptz,
  primary key (user_id, session_id)
);
alter table pilot_private.student_devices enable row level security;
revoke all on pilot_private.student_devices from public, anon, authenticated;

-- Staff are never limited: admins (teachers) and curators.
create or replace function pilot_private.is_staff(person uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from pilot_private.teachers t where t.user_id = person)
      or exists (select 1 from pilot_private.curators c where c.user_id = person);
$$;

-- false only for a session that was logged out by a newer device.
create or replace function pilot_private.device_ok() returns boolean
language sql stable security definer set search_path to '' as $$
  select not exists (select 1 from pilot_private.student_devices d
    where d.user_id = auth.uid() and d.session_id = nullif(auth.jwt()->>'session_id', '')::uuid and d.kicked_at is not null);
$$;

-- Called by the page after every load of the state. 'ok' or 'kicked'.
create or replace function public.prototype_device_check(p_label text default '') returns text
language plpgsql security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
  sess uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
  row_kicked timestamptz;
begin
  if actor is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if sess is null or pilot_private.is_staff(actor) then return 'ok'; end if;
  perform pg_advisory_xact_lock(hashtextextended('devices|' || actor::text, 0));
  select d.kicked_at into row_kicked from pilot_private.student_devices d where d.user_id = actor and d.session_id = sess;
  if found then
    if row_kicked is not null then return 'kicked'; end if;
    update pilot_private.student_devices set seen_at = now() where user_id = actor and session_id = sess and seen_at < now() - interval '1 minute';
    return 'ok';
  end if;
  insert into pilot_private.student_devices (user_id, session_id, label) values (actor, sess, left(coalesce(btrim(p_label), ''), 80));
  -- More than two live devices: the earliest sign-ins leave.
  update pilot_private.student_devices set kicked_at = now()
    where user_id = actor and kicked_at is null and session_id in (
      select d.session_id from pilot_private.student_devices d where d.user_id = actor and d.kicked_at is null
      order by d.created_at desc offset 2);
  -- Wake the student's other pages at once, so the logged-out one learns it within seconds.
  if found then perform pilot_private.bump_sync(array[actor]); end if;
  -- Old logged-out rows are not needed for long.
  delete from pilot_private.student_devices where user_id = actor and kicked_at < now() - interval '60 days';
  return 'ok';
end;
$$;

-- The admin of the student's group: the live devices, newest first.
create or replace function public.prototype_devices(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare desk uuid := pilot_private.desk_of(auth.uid());
begin
  if desk is null or not exists (select 1 from pilot_private.prototype_roster r where r.teacher_id = desk and r.student_id = p_student) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('label', d.label, 'created', d.created_at, 'seen', d.seen_at) order by d.created_at desc)
    from pilot_private.student_devices d where d.user_id = p_student and d.kicked_at is null), '[]'::jsonb);
end;
$$;

-- Reset: every device of the student is logged out; the next two sign-ins are free again.
create or replace function public.prototype_devices_reset(p_student uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare desk uuid := pilot_private.desk_of(auth.uid());
begin
  if desk is null or not exists (select 1 from pilot_private.prototype_roster r where r.teacher_id = desk and r.student_id = p_student) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  update pilot_private.student_devices set kicked_at = now() where user_id = p_student and kicked_at is null;
  perform pilot_private.bump_sync(array[p_student]);
end;
$$;

revoke all on function public.prototype_device_check(text), public.prototype_devices(uuid), public.prototype_devices_reset(uuid) from public, anon;
grant execute on function public.prototype_device_check(text), public.prototype_devices(uuid), public.prototype_devices_reset(uuid) to authenticated;
revoke all on function pilot_private.device_ok(), pilot_private.is_staff(uuid) from public, anon, authenticated;

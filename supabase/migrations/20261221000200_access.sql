-- Who may get in (owner's decision 2026-12-20):
-- * A person who signs up without a link sends a request: the account exists but stays closed («Заявка отправлена»)
--   until an admin accepts it as a student of a group or as a curator, or rejects it (the account is deleted).
--   Requests nobody answered are deleted after 14 days.
-- * Invite links made by an admin (7 days, can be switched off):
--     group   — the student goes straight into that group (with its curator), no waiting;
--     curator — the person becomes a curator; the admin gives them a group later;
--     admin   — a request to become an admin (still accepted by an admin), for the hidden admin sign-up.
-- * «Куратор» chosen at sign-up no longer makes a curator: the role came from data the person can change himself.
-- Apply after 20261221000100_curator_cabinet.sql. pilot_setup_profile is a copy of 20261219000100_roles.sql with the
-- role part changed.

create table if not exists pilot_private.access_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now());
alter table pilot_private.access_requests enable row level security;
revoke all on pilot_private.access_requests from public, anon, authenticated;

create table if not exists pilot_private.invite_links (
  token text primary key check (token ~ '^[0-9a-f]{32}$'),
  teacher_id uuid not null,
  kind text not null check (kind in ('group', 'curator', 'admin')),
  class_id text not null default '',
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (teacher_id, kind, class_id));
alter table pilot_private.invite_links enable row level security;
revoke all on pilot_private.invite_links from public, anon, authenticated;

-- A request ends by itself once the person has a place: a group, a curator's or an admin's role.
create or replace function pilot_private.access_done() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  delete from pilot_private.access_requests where user_id = (to_jsonb(new)->>case when tg_table_name = 'prototype_roster' then 'student_id' else 'user_id' end)::uuid;
  return new;
end;
$$;
drop trigger if exists access_done on pilot_private.prototype_roster;
create trigger access_done after insert on pilot_private.prototype_roster for each row execute function pilot_private.access_done();
drop trigger if exists access_done on pilot_private.curators;
create trigger access_done after insert on pilot_private.curators for each row execute function pilot_private.access_done();
drop trigger if exists access_done on pilot_private.teachers;
create trigger access_done after insert on pilot_private.teachers for each row execute function pilot_private.access_done();

-- A live link (not switched off, not out of date).
create or replace function pilot_private.invite_of(p_token text) returns pilot_private.invite_links
language sql stable security definer set search_path to '' as $$
  select l.* from pilot_private.invite_links l where l.token = lower(btrim(coalesce(p_token, ''))) and l.expires_at > now();
$$;

CREATE OR REPLACE FUNCTION public.pilot_setup_profile()
 RETURNS TABLE(user_id uuid, display_name text, is_teacher boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  account auth.users;
  link pilot_private.invite_links;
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
    link := pilot_private.invite_of(account.raw_user_meta_data->>'invite');
    if exists (select 1 from pilot_private.group_curators g where g.email = lower(account.email) and g.user_id is null)
      or exists (select 1 from pilot_private.curator_invites i where i.email = lower(account.email)) then
      -- An admin has already invited this email: the person is the curator of those groups.
      insert into pilot_private.curators (user_id) values (account.id) on conflict do nothing;
      update pilot_private.group_curators g set user_id = account.id where g.email = lower(account.email) and g.user_id is null;
      delete from pilot_private.curator_invites i where i.email = lower(account.email);
      perform pilot_private.bump_sync(array(select t.user_id from pilot_private.teachers t));
    elsif link.kind = 'curator' then
      insert into pilot_private.curators (user_id) values (account.id) on conflict do nothing;
      perform pilot_private.bump_sync(array(select t.user_id from pilot_private.teachers t));
    elsif link.kind = 'group' and exists (select 1 from pilot_private.workspace_core w cross join lateral jsonb_array_elements(w.content->'classes') c
        where w.teacher_id = link.teacher_id and c->>'id' = link.class_id) then
      insert into pilot_private.prototype_roster (teacher_id, class_id, student_id) values (link.teacher_id, link.class_id, account.id) on conflict do nothing;
      perform pilot_private.bump_sync(pilot_private.staff_of(link.teacher_id, link.class_id));
    elsif (link.kind = 'admin' or account.raw_user_meta_data->>'requested_role' = 'teacher')
      and not exists (select 1 from pilot_private.teachers t where t.user_id = account.id) then
      -- Nobody becomes an admin alone: this is a request.
      insert into pilot_private.admin_requests (user_id) values (account.id) on conflict do nothing;
      insert into pilot_private.letters (email, kind, data) values ('levelline26@gmail.com', 'admin-request',
        jsonb_build_object('name', left(coalesce(account.raw_user_meta_data->>'display_name', ''), 80), 'email', account.email));
      perform pilot_private.bump_sync(array(select t.user_id from pilot_private.teachers t));
    elsif not exists (select 1 from pilot_private.teachers t where t.user_id = account.id)
      and not exists (select 1 from pilot_private.curators t where t.user_id = account.id)
      and not exists (select 1 from pilot_private.prototype_roster r where r.student_id = account.id) then
      -- No link: the account waits until an admin lets the person in.
      insert into pilot_private.access_requests (user_id) values (account.id) on conflict do nothing;
      perform pilot_private.bump_sync(array(select t.user_id from pilot_private.teachers t));
    end if;
  end if;
  return query select p.user_id, p.display_name,
    exists(select 1 from pilot_private.teachers t where t.user_id = p.user_id)
    from public.pilot_profiles p where p.user_id = account.id;
end;
$function$;

-- The page asks first: 'wait' = the request is not answered yet, the cabinet stays closed.
create or replace function public.prototype_access_status() returns text
language plpgsql security definer set search_path to '' as $$
begin
  perform public.pilot_setup_profile();
  return case when exists (select 1 from pilot_private.access_requests q where q.user_id = auth.uid()) then 'wait' else 'ok' end;
end;
$$;

-- What a link leads to, for the sign-up page (anyone may ask; the token itself is the secret).
create or replace function public.prototype_invite_info(p_token text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  link pilot_private.invite_links;
  title text;
begin
  select l.* into link from pilot_private.invite_links l where l.token = lower(btrim(coalesce(p_token, '')));
  if not found then return jsonb_build_object('state', 'none'); end if;
  if link.expires_at <= now() then return jsonb_build_object('state', 'old'); end if;
  if link.kind = 'group' then
    select left(c->>'title', 120) into title from pilot_private.workspace_core w cross join lateral jsonb_array_elements(w.content->'classes') c
      where w.teacher_id = link.teacher_id and c->>'id' = link.class_id;
    if title is null then return jsonb_build_object('state', 'none'); end if;
  end if;
  return jsonb_build_object('state', 'ok', 'kind', link.kind, 'group', title);
end;
$$;

-- An admin makes (or makes again: the old one stops) a link for 7 days.
create or replace function public.prototype_invite_make(p_kind text, p_class text default '') returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  teacher uuid := pilot_private.require_teacher();
  place text := case when p_kind = 'group' then coalesce(p_class, '') else '' end;
  made pilot_private.invite_links;
begin
  if p_kind not in ('group', 'curator', 'admin') then raise exception 'Invalid link' using errcode = '22023'; end if;
  if p_kind = 'group' and not exists (select 1 from pilot_private.workspace_core w cross join lateral jsonb_array_elements(w.content->'classes') c
      where w.teacher_id = teacher and c->>'id' = place) then
    raise exception 'Class access denied' using errcode = '42501';
  end if;
  insert into pilot_private.invite_links (token, teacher_id, kind, class_id, created_by, expires_at)
    values (replace(gen_random_uuid()::text, '-', ''), teacher, p_kind, place, auth.uid(), now() + interval '7 days')
    on conflict (teacher_id, kind, class_id) do update set token = excluded.token, created_by = excluded.created_by,
      created_at = now(), expires_at = excluded.expires_at
    returning * into made;
  perform pilot_private.bump_sync(pilot_private.staff_of(teacher, null));
  return jsonb_build_object('kind', made.kind, 'class', made.class_id, 'token', made.token, 'expires', made.expires_at);
end;
$$;

create or replace function public.prototype_invite_off(p_kind text, p_class text default '') returns void
language plpgsql security definer set search_path to '' as $$
declare teacher uuid := pilot_private.require_teacher();
begin
  delete from pilot_private.invite_links where teacher_id = teacher and kind = p_kind
    and class_id = case when p_kind = 'group' then coalesce(p_class, '') else '' end;
  perform pilot_private.bump_sync(pilot_private.staff_of(teacher, null));
end;
$$;

-- For the admin: requests waiting for an answer and the live links. Requests older than 14 days are deleted here.
create or replace function public.prototype_access_admin() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare teacher uuid := pilot_private.require_teacher();
begin
  delete from auth.users u where u.id in (select q.user_id from pilot_private.access_requests q where q.created_at < now() - interval '14 days')
    and not exists (select 1 from pilot_private.prototype_roster r where r.student_id = u.id)
    and not exists (select 1 from pilot_private.teachers t where t.user_id = u.id)
    and not exists (select 1 from pilot_private.curators t where t.user_id = u.id);
  return jsonb_build_object(
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', q.user_id, 'email', u.email,
        'name', coalesce(p.display_name, ''), 'at', (extract(epoch from q.created_at) * 1000)::bigint) order by q.created_at)
      from pilot_private.access_requests q join auth.users u on u.id = q.user_id left join public.pilot_profiles p on p.user_id = q.user_id), '[]'::jsonb),
    'links', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'class', l.class_id, 'token', l.token,
        'expires', (extract(epoch from l.expires_at) * 1000)::bigint))
      from pilot_private.invite_links l where l.teacher_id = teacher and l.expires_at > now()), '[]'::jsonb));
end;
$$;

-- The answer: 'student' (into p_class), 'curator', or 'no' (the account is deleted).
create or replace function public.prototype_access_answer(p_user uuid, p_as text, p_class text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare
  teacher uuid := pilot_private.require_teacher();
  title text;
begin
  if not exists (select 1 from pilot_private.access_requests q where q.user_id = p_user) then
    raise exception 'No such request' using errcode = '42501';
  end if;
  if p_as = 'student' then
    select left(c->>'title', 120) into title from pilot_private.workspace_core w cross join lateral jsonb_array_elements(w.content->'classes') c
      where w.teacher_id = teacher and c->>'id' = p_class;
    if title is null then raise exception 'Class access denied' using errcode = '42501'; end if;
    insert into pilot_private.prototype_roster (teacher_id, class_id, student_id) values (teacher, p_class, p_user) on conflict do nothing;
    insert into pilot_private.notices (user_id, sender_id, body, link) values (p_user, auth.uid(), 'Вас добавили в группу «' || title || '»', '#/s/home');
  elsif p_as = 'curator' then
    insert into pilot_private.curators (user_id) values (p_user) on conflict do nothing;
  elsif p_as = 'no' then
    delete from auth.users where id = p_user;
  else
    raise exception 'Invalid answer' using errcode = '22023';
  end if;
  perform pilot_private.bump_sync(pilot_private.staff_of(teacher, null) || p_user);
end;
$$;

revoke all on function public.prototype_access_status(), public.prototype_invite_make(text, text), public.prototype_invite_off(text, text),
  public.prototype_access_admin(), public.prototype_access_answer(uuid, text, text) from public, anon;
grant execute on function public.prototype_access_status(), public.prototype_invite_make(text, text), public.prototype_invite_off(text, text),
  public.prototype_access_admin(), public.prototype_access_answer(uuid, text, text) to authenticated;
revoke all on function public.prototype_invite_info(text) from public;
grant execute on function public.prototype_invite_info(text) to anon, authenticated;
revoke all on function pilot_private.invite_of(text), pilot_private.access_done() from public, anon, authenticated;

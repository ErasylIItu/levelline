-- Anyone can register as a teacher: the role is taken from the sign-up form
-- (user metadata requested_role) once, when the profile is first created.
-- After that the role never changes: one email = one account = one role.

create or replace function public.pilot_setup_profile()
 returns table(user_id uuid, display_name text, is_teacher boolean)
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
  if found and account.raw_user_meta_data->>'requested_role' = 'teacher' then
    insert into pilot_private.teachers (user_id) values (account.id) on conflict do nothing;
  end if;
  return query select p.user_id, p.display_name,
    exists(select 1 from pilot_private.teachers t where t.user_id = p.user_id)
    from public.pilot_profiles p where p.user_id = account.id;
end;
$function$;

-- Which role an email is already registered with (null if the email is free).
-- Used by the sign-up form to block registering the same email with another role.
create or replace function public.prototype_email_role(p_email text)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select jsonb_build_object(
    'role', case when exists(select 1 from pilot_private.teachers t where t.user_id = u.id)
      or (not exists(select 1 from public.pilot_profiles p where p.user_id = u.id)
          and u.raw_user_meta_data->>'requested_role' = 'teacher')
      then 'teacher' else 'student' end,
    'confirmed', u.email_confirmed_at is not null)
  from auth.users u
  where lower(u.email) = lower(btrim(p_email))
  limit 1;
$function$;

revoke all on function public.prototype_email_role(text) from public;
grant execute on function public.prototype_email_role(text) to anon, authenticated;

-- Accounts that already asked for teacher access before this change become teachers.
insert into pilot_private.teachers (user_id)
  select u.id from auth.users u
  where u.raw_user_meta_data->>'requested_role' = 'teacher'
    and not exists(select 1 from pilot_private.teachers t where t.user_id = u.id)
on conflict do nothing;

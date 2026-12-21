-- Security check 2026-12-21: prototype_student_words let staff read the words of ANY student who is in a class
-- with the same id as one of their own classes. Class ids are chosen by the page (prototype_save_part accepts any
-- ^[A-Za-z0-9_-]{1,80}$), so an admin of another desk could name a class like ours and read our students' words.
-- Now the student's roster row must belong to the caller's own desk (admin) or own group (curator).
-- Test: «an admin of another school cannot see our student's words» in tools/test-db/roles-test.mjs.
create or replace function public.prototype_student_words(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null or not exists (select 1 from pilot_private.prototype_roster r
      where r.student_id = p_student and r.teacher_id = pilot_private.staff_desk(r.class_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(w.data - 'pic') from pilot_private.student_words w where w.user_id = p_student), '[]'::jsonb);
end;
$$;
revoke all on function public.prototype_student_words(uuid) from public, anon;
grant execute on function public.prototype_student_words(uuid) to authenticated;

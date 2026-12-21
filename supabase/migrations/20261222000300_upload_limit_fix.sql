-- Fix of r80 (20261222000200_write_limits.sql), found on the second check:
-- 1. 300 MB and 60 files a day were too tight. The course has 189 voice exercises, a recording is up to ~0.5 MB a minute, every
--    repeated recording is a new file and nothing is deleted: a hard-working student could reach the limit. Now 1 GB and 200 a day.
-- 2. The check read the files of ALL people on every upload (storage.foldername(name) cannot use an index).
--    A person's files are the names from '<id>/' up to '<id>0' ('0' is the next character after '/'): the index on
--    (bucket_id, name collate "C") finds them at once.
create or replace function pilot_policy.answers_upload_ok() returns boolean
language sql stable security definer set search_path to '' as $$
  select pilot_private.is_member((select auth.uid()))
    and (select count(*) filter (where o.created_at > now() - interval '1 day') < 200
            and coalesce(sum((o.metadata->>'size')::bigint), 0) < 1024 * 1024 * 1024
         from storage.objects o where o.bucket_id = 'answers'
           and o.name collate "C" >= (select auth.uid())::text || '/'
           and o.name collate "C" < (select auth.uid())::text || '0');
$$;
revoke all on function pilot_policy.answers_upload_ok() from public, anon;
grant execute on function pilot_policy.answers_upload_ok() to authenticated;

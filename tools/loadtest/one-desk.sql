-- TEST SERVERS ONLY. Puts all students of run k1 into the workspace of its first teacher: 40 groups of 25, like the real site,
-- where nearly everybody is in one workspace. The other nine teachers become admins of the same workspace.
\set ON_ERROR_STOP 1
begin;
set local statement_timeout = 0;
do $$ begin if exists (select 1 from auth.users where email !~ '@example\.com$') then raise exception 'real people here: not a test server'; end if; end $$;
set local session_replication_role = replica;   -- no change marks for 300,000 moved rows
create temp table t as select (select id from auth.users where email = 'loadtest-k1-t1@example.com') as desk;
create temp table s as select id, 'g' || lpad((((regexp_replace(email, '^.*-s(\d+)@.*$', '\1'))::int - 1) / 25 + 1)::text, 2, '0') as cid
  from auth.users where email ~ '^loadtest-k1-s\d+@';
create temp table old as select id from auth.users where email ~ '^loadtest-k1-t\d+@';
update pilot_private.prototype_responses r set teacher_id = t.desk, class_id = s.cid from s, t where r.student_id = s.id;
update pilot_private.prototype_completions r set teacher_id = t.desk, class_id = s.cid from s, t where r.student_id = s.id;
update pilot_private.prototype_roster r set teacher_id = t.desk, class_id = s.cid from s, t where r.student_id = s.id;
delete from pilot_private.class_marks where student_id in (select id from s);
insert into pilot_private.class_marks (teacher_id, student_id, mark) select t.desk, s.id, 1 from s, t;
set local session_replication_role = origin;
update pilot_private.prototype_workspaces w set revision = revision + 1, content = jsonb_set(w.content, '{classes}',
  (select jsonb_agg(c || jsonb_build_object('id', 'g' || lpad(n::text, 2, '0'), 'title', 'Группа ' || n) order by n)
   from generate_series(1, 40) n, (select c from jsonb_array_elements(w.content->'classes') c where c->>'id' = 'c4mpx6ug') x))
  from t where w.teacher_id = t.desk;
delete from pilot_private.prototype_workspaces w using old where w.teacher_id = old.id and w.teacher_id <> (select desk from t);
update pilot_private.teachers x set desk_id = (select desk from t) from old where x.user_id = old.id and x.user_id <> (select desk from t);
commit;
vacuum analyze pilot_private.prototype_responses; vacuum analyze pilot_private.prototype_completions; analyze pilot_private.prototype_roster;
select 'answers', count(*) from pilot_private.prototype_responses r join auth.users u on u.id = r.teacher_id where u.email = 'loadtest-k1-t1@example.com';

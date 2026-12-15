-- Students' requests read the small pieces from 20261213000100_workspace_pieces.sql instead of the whole workspace.

-- Same result as before for every caller: they read content->'keys'->lesson->exercise and content->'classes'.
create or replace function pilot_private.prototype_assignment(p_class text, p_lesson text)
 returns table(teacher_id uuid, content jsonb)
 language sql stable security definer set search_path to '' as $function$
  select c.teacher_id,
    case when l.keys is null then c.content else jsonb_set(c.content, array['keys', p_lesson], l.keys, true) end
  from pilot_private.prototype_roster r
  join pilot_private.workspace_core c on c.teacher_id = r.teacher_id
  left join pilot_private.workspace_lessons l on l.teacher_id = c.teacher_id and l.lesson_id = p_lesson
  where r.class_id = p_class and r.student_id = (select auth.uid())
    and pilot_private.prototype_lesson_state(c.teacher_id, c.content, p_class, p_lesson, r.student_id) = 'open';
$function$;

-- prototype_state and prototype_class_rating: only the source of the data changes, so the edit is done in place
-- and stops if the live text is not what it was written for.
do $do$
declare
  def text;
  parts text[] := array[
    ['public.prototype_state()', E'    select w.teacher_id, c->>''id'' as class_id, c, w.content\n    from pilot_private.prototype_workspaces w\n',
      E'    select w.teacher_id, c->>''id'' as class_id, c, w.content\n    from pilot_private.workspace_core w\n'],
    ['public.prototype_state()', 'select v.teacher_id, v.class_id, v.content, x.a, x.n,', 'select v.teacher_id, v.class_id, v.content, wl.public, x.a, x.n,'],
    ['public.prototype_state()', E'with ordinality as x(a, n)\n    where not teacher and v.content->''publicLessons'' ? (x.a->>''id'')',
      E'with ordinality as x(a, n)\n    join pilot_private.workspace_lessons wl on wl.teacher_id = v.teacher_id and wl.lesson_id = x.a->>''id'' and wl.public is not null\n    where not teacher'],
    ['public.prototype_state()', 'jsonb_object_agg(l.a->>''id'', l.content->''publicLessons''->(l.a->>''id''))', 'jsonb_object_agg(l.a->>''id'', l.public)'],
    ['public.prototype_state()', 'l.content->''publicLessons''->(l.a->>''id'')->''title''', 'l.public->''title'''],
    ['public.prototype_class_rating(text)', 'from pilot_private.prototype_workspaces w', 'from pilot_private.workspace_core w']];
  i integer;
begin
  for i in 1 .. array_length(parts, 1) loop
    def := pg_get_functiondef(parts[i][1]::regprocedure);
    if (length(def) - length(replace(def, parts[i][2], ''))) / length(parts[i][2]) <> 1 then
      raise exception 'fast_answers: part % does not match the live function', i;
    end if;
    execute replace(def, parts[i][2], parts[i][3]);
  end loop;
end $do$;

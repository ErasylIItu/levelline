-- Indexes recommended by the Supabase performance advisor (unindexed foreign keys).
-- They keep lookups by student fast as the number of students and answers grows.
create index if not exists prototype_completions_student_id_idx on pilot_private.prototype_completions (student_id);
create index if not exists prototype_responses_student_id_idx on pilot_private.prototype_responses (student_id);
create index if not exists prototype_roster_student_id_idx on pilot_private.prototype_roster (student_id);
create index if not exists pilot_completions_student_id_idx on public.pilot_completions (student_id);
create index if not exists pilot_submissions_exercise_id_idx on public.pilot_submissions (exercise_id);
create index if not exists pilot_submissions_student_id_idx on public.pilot_submissions (student_id);

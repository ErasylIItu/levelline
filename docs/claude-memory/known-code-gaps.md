---
name: known-code-gaps
description: Gaps found while reading the whole project on 2026-12-15 (r54) - base database schema not in the repo, bell notifications do not reach other users in the cloud, site lock is browser-side only
metadata:
  type: project
---

Found by reading the code on 2026-12-15 (r54); nothing was changed, the live database was not checked.

- The base schema is NOT in the repo or git history: tables `pilot_private.prototype_*`, `teachers`, `public.pilot_*`, and functions `prototype_save`, `prototype_save_personal`, `prototype_finish`, `prototype_comment`, `prototype_enroll`, `prototype_name`. The migrations folder only has changes on top, so the database cannot be rebuilt from it.
- Bell notifications: `notify()` writes to `S.notifications[other user]`, but `personal()` in cloud.js saves only the signed-in user's own part. So with the cloud, "lesson opened" / "added to class" / "teacher commented" do not reach the other person. Comments are still seen on the student's page «Сообщения».
- `SITE_LOCK` only hides the pages in the browser; it does not close registration: on 2026-12-15 Supabase Auth had sign-ups ON (disable_signup false, email confirmation on), and a new account may ask for the teacher role.
- The whole teacher workspace is one jsonb and is sent in full on every teacher save. The load tests used a 19-lesson copy (749 kB); since 2026-12-15 the account has 77 lessons, not measured.

**Why:** these are not visible from HANDOVER.md.
**How to apply:** check whether each is still true before quoting; fix only after the user's yes. Related: [[capacity-and-plans]], [[site-lock]], [[edvibe-source-lessons]].

2026-12-19: the base-schema gap is closed: supabase/schema/live-2026-12-19.sql (structure read from the live database, compared, identical). See [[test-copy]].
The bell gap is fixed in stage 1 (table `notices`), on the test copy only, see [[roles-and-final-test-plan]].

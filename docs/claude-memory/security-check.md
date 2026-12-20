---
name: security-check
description: "Read-only security check of Level Line finished 2026-12-16 — open hole: anyone can register as a teacher; what was confirmed on the live database"
metadata:
  type: project
---

Checked on the live database `level-line-pilot` (read only), 2026-12-16.

- **Open hole (not fixed yet, needs the user's yes):** `pilot_setup_profile` makes an account a teacher when sign-up sends `requested_role = 'teacher'`; sign-up is open on the server, the site lock is browser-side only. Such a teacher can enroll any student by email without consent (`prototype_enroll`), and then the storage policy `answers select` (`teaches_student`) lets them read that student's voice and photo answers.
- **Smaller than thought:** `prototype_enroll` refuses accounts that are already teachers, so a teacher normally cannot get into another teacher's class.
- **Fine:** anon has no rights on functions or tables, RLS is on everywhere, students cannot write tables directly, size limits are 12.5 MB (workspace) and 2.5 MB (personal data).
- Test teacher account «Test» with its empty class was deleted 2026-12-16 at the user's request; teachers left: «teacher» (A2, 77 lessons) and «aru».

**Why:** the users are schoolchildren; this must be closed before the site opens.
**How to apply:** remind before removing the site lock. See [[site-lock]], [[known-code-gaps]], [[accounts-and-repos]].

Decision 2026-12-16: told about the teacher hole, the owner answered «не трогай учительскую, просто открой сайт». The site is open since r73 with teacher registration unchanged; do not change it without a new request.
- Update 2026-12-20: since r75 «Админ» at sign-up is only a request accepted by an existing admin, so the «anyone can register as a teacher» gap is closed.

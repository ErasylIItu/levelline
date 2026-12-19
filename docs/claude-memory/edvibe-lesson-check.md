---
name: edvibe-lesson-check
description: "Full check of the 77 lessons copied from Edvibe (2026-12-16): what is broken, where the list is, what must not be auto-fixed"
metadata:
  type: project
---

Read-only check of all 77 lessons finished 2026-12-16; full list per lesson is in `ПРОВЕРКА-УРОКОВ-EDVIBE.md` (repo root, not deployed). **67 tasks fixed in the live database 2026-12-16** (workspace revision 341 -> 342) after the user's «исправь все». Not fixed: 66 5.5 and section 6, they need the teacher's answers. Backup before the fix: `C:/Users/erasy/Documents/levelline-backups/lessons-2026-12-16-rev341.json`.

Code: `selOpts` now reads the star on either side of the word, and `convert.mjs` keeps NotStated. The site part is live since r68 (2026-12-16).

How lessons were edited safely: change `content.lessons`, rebuild `publicLessons` and `keys` with the site's own `cloudExercise` in node vm, check that untouched tasks rebuild identically, then one SQL update that checks `revision` (rehearse with a raised exception first).

What was wrong before the fix:

- Star before the word (`[ate/*has eaten]`): 10 tasks, 69 gaps, 35 graded wrongly. `selOpts`/`selCorrect` in exercises.js read only a trailing star.
- Trap: in 3 gaps the author's star is on the wrong option (43 1.6 gap 7 just; 47 8.4 gap 1 boring; 57 1.9 gap 6 is said). Fix the lesson data, not only the code.
- `tools/edvibe/convert.mjs` turned "NotStated" into False: 15 items in 12 tasks. The site supports it (`data.ns`, `v:'ns'`).
- In typed gaps `[walk/was walking]` accepts both and shows the first: wrong in 44 1.6, 46 1.11, 47 1.5, 47 1.9, 18 1.6, 4 1.7.

**Why:** the user found a visible star in lesson 41 task 1.4 and asked for a full analysis.
**How to apply:** use the file as the fix list; section 6 needs the teacher's answers. Related: [[edvibe-source-lessons]], [[edvibe-parity-plan]].

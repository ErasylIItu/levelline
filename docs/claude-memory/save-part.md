---
name: save-part
description: Teacher saving sends only the changed lesson, live since r74 (2026-12-18); the first real teacher save still has to be watched
metadata:
  type: project
---

Live since 2026-12-18: migration `20261218000100_save_part.sql` applied through the SQL Editor (the owner signed in to Supabase in the app's browser pane), site r74. Test in `tools/save-part-test`.
Live numbers that day: main teacher workspace 83 lessons, 3.77 MB, revision 348.

**Why:** the old `prototype_save` sent every lesson each time and refuses over 12.5 MB, near 275 lessons.
**How to apply:** raise `CLOUD_FORMAT` in cloud.js whenever answer keys are built differently. No real teacher save had been made on r74 when this was written; check it on the next teacher edit. Related: [[capacity-and-plans]], [[deploy-target-levelline]].

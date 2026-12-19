---
name: lesson-drag-order
description: Lessons are reordered by dragging rows like on Edvibe (reorder.js) - live since r55 (2026-12-15), not committed at that moment; Edvibe's other list looks were left out
metadata:
  type: project
---

The user showed an Edvibe screen recording and wanted the same way to change the order of lessons. Done in `prototype-r21/reorder.js` for the material list and the class tab «Уроки»; no database change. Not tried on a real phone.

Left out on purpose, needs a Figma mockup first: lesson pictures in the list, a large «Редактировать» button, a floating «Добавить урок».

Testing without the live database: serve the project and replace `openCloud` (appended to cloud.js) with a stub returning made-up data, and turn SITE_LOCK off in the served copy only.

**Why:** with 77 lessons the old "one step up" button was unusable.
**How to apply:** check `?v=` in index.html and git log for whether it is live. Related: [[phone-lesson-layout]], [[deploy-target-levelline]].

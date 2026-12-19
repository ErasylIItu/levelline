---
name: games-fixes-r63
description: Full test of «Ойындар» on 2026-12-16 and its fixes (r63); sentences must never come from lessons; what is left to propose
metadata:
  node_type: memory
  type: project
  originSessionId: bd6c99dd-0ea6-4dce-a4a0-f11088260baf
  modified: 2026-12-15T22:08:33.268Z
---

On 2026-12-16 the owner asked for a full test of the games, then «исправь все что выявил». Fixes are live since r63 (2026-12-16, after the owner's «Да, выкладывай»); next deploy is r63 → r64. Not committed to git.

- «Собери предложение» must not take phrases from lessons: students receive `order_sentence` already mixed (cloudExercise), so the mixed order was called right. Sentences now live in `BASE_SENTENCES` (games2.js, hand-written EN/KZ/RU) plus `vocab/sentences.json` (made by `tools/vocab/sentences.mjs`, shown only for the student's own words).
- The new Kazakh sentences were written by Claude and need the teacher's check, like the verbs in [[irregular-verbs]].
- On phones the student's bottom bar has «Ойындар» instead of «Профиль» (profile opens from the avatar).
- Proposed, not approved yet: choice of 5/10/20 questions, «Повторить ошибки», quick game with today's words, A1 starter set for an empty dictionary.

**Why:** a made-up test student had no lesson phrases, so the worst bug was found by the owner, not by the test.
**How to apply:** test games with data like real students have (lesson exercises, phrases). Related: [[games-page-design]].

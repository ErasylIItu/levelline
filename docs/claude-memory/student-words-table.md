---
name: student-words-table
description: Saving only the changed word plus the new ILS-Prep word review (repeat.js, curator word stats) - built and tested on the test copy 2026-12-20, NOT on the live DB or site
metadata:
  type: project
---

2026-12-20 the owner decided «обязательно» that only the changed word is saved (also as preparation for the Kazakhstan server, [[kz-hosting-research]]). Built the same day on test copy 8794:
- migration `supabase/migrations/20261220000100_student_words.sql`: table `pilot_private.student_words` (one row a word), `prototype_words_save(p_put, p_drop)`, `prototype_state` reads words from the table, `prototype_save_personal` drops `words` (an older page's whole list is turned into rows), a one-time move of everybody's words at the end;
- `cloud.js` sends only changed/deleted words (`savedWords`, `wordChanges`); `words.js` uploads word pictures to `answers/<id>/` and `wordPicsUp()` moves old data: pictures into files when the student opens the dictionary.
- Checked: roles-test 172 ok (new block), save-part and words tests ALL OK; in the browser one added word = 150 bytes, a deletion = 34 bytes, reload keeps them, a picture becomes a storage link and shows.

**Why:** the whole personal row (15-93 KB with pictures) was sent after every answer; two devices could overwrite each other.
**How to apply:** NOT applied to the live database and NOT deployed; needs the owner's «да», a backup first, the migration, then the site deploy (r76). Deploy both together as r76.

Also built 2026-12-20 on 8794 (same migration file + `repeat.js`): review like ILS-Prep with 4 grades, swipe by finger and mouse, 10 new words a day (student can set 5-30), games do not move the schedule, «Учить / Знаю» in the base, swipe sort, list import, home link `#/s/words?review=1`, curator/admin «Слова» button with `prototype_student_words`. Tests: words-test 32 ok, roles-test 178 ok, kk/en added. Details in HANDOVER «Повторение слов как в ILS-Prep». Next agreed work: curator/admin cabinet stages 2-6 ([[roles-and-final-test-plan]]).
- 2026-12-20: LIVE as r76 at the owner's command («залей на гит и на сайт»): migrations student_words, two_devices, curator_cabinet applied via the Supabase connector (CLI blocked by Windows); 23 words moved, none lost; backup tables pilot_private.backup_r76_preferences/_responses/_functions in the live DB.

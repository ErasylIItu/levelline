---
name: edvibe-source-lessons
description: "Where the owner's Edvibe lessons live (marathon Level line) and how their data can be read for moving them to our site"
metadata:
  node_type: memory
  type: project
  originSessionId: 4418ea7e-e249-4a88-8b93-dc2e0398a70b
  modified: 2026-12-11T19:56:23.526Z
---

The owner's English lessons on Edvibe are in the marathon "Level line" (id 63947, 77 lessons), not in "Материалы": edvibe.com/cabinet/school/marathons/marathon/63947/lessons. Lessons picked to move first (2026-12-12): To be (LessonId 18795923), Pronouns (18795925), Possessive nouns (18796023, book 1155863), There is/There are and demonstratives (18795924); skip "Ағылшын әріптерін дұрыс дыбыстау" between To be and Pronouns.

Each exercise's full data, correct answers included, is in the Vue prop `exercise` (JsonData + Type) on an ancestor of `.exercise-wrapper-slot` (reach it via `el.__vueComponent._.props`). Gap syntax is close to ours: `[is]`, select `[have */ has]`.

2026-12-12: To be copied to the teacher account entonistiv@gmail.com as material "Level line (Edvibe)" (material mk65uktz, lesson lkojmg6p, 7 sections, 44 exercises, 12 images in bucket lesson-media). Not copied: the "match words to pictures" task (Edvibe Type 17, no such type here); link buttons became green notes with the address. Method: dump via Vue props in the lesson editor → POST to a local CORS server on 127.0.0.1:8765 → convert with a node script (scratchpad, not in repo) → upload media + push into S + Cloud.persist() from the teacher's page (Chrome needed the user's local-network permission once).

**Why:** the user wants these lessons moved to our site.
**How to apply:** copy only after the user gives explicit permission; change nothing on Edvibe. Related: [[deploy-target-levelline]].

**All 12 queued lessons copied 2026-12-12** into material mk65uktz (14 lessons with To be and Pronouns lync1rtc): possessive l6w2hl2f, there is lapsqw86, Monsters lcn7ujcl, Frozen li1no63m, Articles lfn8p0w1, Prepositions lzpyvm0z, Present simple lvtpdxvy, Friends lrzogle1, Present Continuous ln6d5pf2, Plurals lasx80pt, Questions l98i2umc, Midterm lkqgffaf. Edvibe traps: a note's title may sit in `Note.Name` while `Name` is empty; a PDF task has extra text in `GooglePDF.Text`; `UrlFull` may be an uncropped collage. Always compare the on-screen words with the copy.

**Whole marathon copied 2026-12-15** (16:04-18:38, about 46 million tokens, mostly re-read context): material mk65uktz now holds all 77 lessons in Edvibe order (63 new + the 14 above, untouched). As of 2026-12-16 all 77 lessons are open in class A2. Scratchpad tools: bridge/data/run3.js (hidden iframes, 3-4 at once; router.push inside the editor does NOT reload a lesson), get2.py, convert2.mjs (now also type 25 topic note, 36 LearningApps, embed types, essay text/picture from `e.Essay`). Chrome sleeps background tabs: load into the site in short awaited chunks. All 17 Drive videos moved to lesson-media as phone-friendly MP4 (2026-12-15); no video points to Drive now. 105 "pdf" tasks still open from Google Drive.
